import {
  addNodeCommand,
  addSketchConstraintCommand,
  addSketchDimensionCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  defaultUnitSettings,
  findBasePlaneId,
  getSketchNode,
  setActiveSketchCommand,
  type InputModifiers,
  type SketchNode,
} from '@3da/core';
import {
  DEFAULT_SNAP_SETTINGS,
  detectSketchProfiles,
  distanceMm,
  initPlanegcsSolver,
  snapPoint,
  type PlanegcsSketchSolver,
  type SketchSolver,
} from '@3da/sketch';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { describeBlockedMove } from './blockedFix';
import { buildMergeOpenEndsCommands, findConstraintsBrokenByMove } from './commands';
import { createIdleNodeController, type IdleNodeController } from './idleController';
import type { FrameScheduler } from './solvedDrag';

function runIdleDrag(
  ctrl: IdleNodeController,
  from: { readonly x: number; readonly y: number },
  to: { readonly x: number; readonly y: number },
  t = 1,
): void {
  const delta = { x: to.x - from.x, y: to.y - from.y };
  ctrl.handleInput({ kind: 'tap', position: from, modifiers: NO_MODS, timestampMs: t });
  ctrl.handleInput({
    kind: 'dragStart',
    position: from,
    start: from,
    delta: { x: 0, y: 0 },
    modifiers: NO_MODS,
    timestampMs: t + 1,
  });
  ctrl.handleInput({
    kind: 'dragMove',
    position: to,
    start: from,
    delta,
    modifiers: NO_MODS,
    timestampMs: t + 2,
  });
  ctrl.handleInput({
    kind: 'dragEnd',
    position: to,
    start: from,
    delta,
    modifiers: NO_MODS,
    timestampMs: t + 3,
  });
}

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

function initSketchStore(
  pts: readonly (readonly [string, number, number])[],
  lines: readonly (readonly [string, string, string])[],
) {
  const doc = createDocument();
  const store = createDocumentStore(doc);
  const planeId = Object.keys(doc.nodes).find((id) => doc.nodes[id]?.kind === 'plane') ?? '';
  store.dispatchBatch('Init sketch', [
    addNodeCommand({
      id: 'sketch-1',
      kind: 'sketch',
      name: 'Sketch 1',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      planeId,
      entities: {},
      dimensions: {},
      constraints: {},
    }),
    setActiveSketchCommand('sketch-1'),
    ...pts.map(([id, xMm, yMm]) =>
      addSketchEntityCommand('sketch-1', { id, kind: 'point', xMm, yMm, construction: false }),
    ),
    ...lines.map(([id, startPointId, endPointId]) =>
      addSketchEntityCommand('sketch-1', {
        id,
        kind: 'line',
        startPointId,
        endPointId,
        construction: false,
      }),
    ),
  ]);
  return store;
}

function setupOpenChainStore(
  lockLastSegment: boolean,
  solver?: SketchSolver,
  frameScheduler?: FrameScheduler,
) {
  const store = initSketchStore(
    [
      ['a', -38, 93],
      ['b', 72, 93],
      ['c', 102, 53],
      ['d', -8, 53],
      ['e', -41, 66],
    ],
    [
      ['l1', 'a', 'b'],
      ['l2', 'b', 'c'],
      ['l3', 'c', 'd'],
      ['l4', 'd', 'e'],
    ],
  );
  store.dispatch(
    addSketchDimensionCommand('sketch-1', {
      id: 'dim-l4',
      kind: 'length',
      entityIds: ['l4'],
      value: 35.48,
      locked: lockLastSegment,
      reference: false,
      labelOffsetMm: { x: 0, y: 4 },
    }),
  );
  const controller = createIdleNodeController({
    store,
    projectToSketch: (pt) => ({ x: pt.x, y: pt.y }),
    snap: (pt, options) =>
      snapPoint({
        pointMm: pt,
        sketch: getSketchNode(store.getDocument(), 'sketch-1') ?? null,
        settings: DEFAULT_SNAP_SETTINGS,
        viewScalePxPerMm: 4,
        options,
      }),
    getViewScalePxPerMm: () => 4,
    solver,
    frameScheduler,
  });
  return { store, controller };
}

function setupRectStore(solver: SketchSolver, frameScheduler?: FrameScheduler) {
  const store = initSketchStore(
    [
      ['p0', 0, 0],
      ['p1', 40, 0],
      ['p2', 40, 20],
      ['p3', 0, 20],
    ],
    [
      ['l0', 'p0', 'p1'],
      ['l1', 'p1', 'p2'],
      ['l2', 'p2', 'p3'],
      ['l3', 'p3', 'p0'],
    ],
  );
  store.dispatchBatch('Rect constraints', [
    addSketchConstraintCommand('sketch-1', { id: 'h0', kind: 'horizontal', entityIds: ['l0'] }),
    addSketchConstraintCommand('sketch-1', { id: 'v1', kind: 'vertical', entityIds: ['l1'] }),
    addSketchConstraintCommand('sketch-1', { id: 'h2', kind: 'horizontal', entityIds: ['l2'] }),
    addSketchConstraintCommand('sketch-1', { id: 'v3', kind: 'vertical', entityIds: ['l3'] }),
  ]);
  const controller = createIdleNodeController({
    store,
    projectToSketch: (pt) => ({ x: pt.x, y: pt.y }),
    snap: (pt) => ({ kind: 'none', positionMm: pt }),
    getViewScalePxPerMm: () => 4,
    solver,
    frameScheduler,
  });
  return { store, controller };
}

describe('close-gap Option A and solver-driven idle node selection/drag', () => {
  let solver: PlanegcsSketchSolver;

  beforeAll(async () => {
    solver = await initPlanegcsSolver({ useDefaultLocateFile: true });
  });

  afterAll(() => {
    solver.dispose();
  });

  it('merges open ends, keeps locked dims locked on blocked drag, solves connected geometry in 1 undo, throttles per frame, and tracks hover', () => {
    const { store, controller } = setupOpenChainStore(false, solver);
    const initialSketch = getSketchNode(store.getDocument(), 'sketch-1');
    if (!initialSketch) {
      throw new Error('Missing sketch');
    }
    expect(detectSketchProfiles(initialSketch).openShapeStatus).toBe('Shape is open · 2 open ends');

    // Dragging without selecting first does nothing
    controller.handleInput({
      kind: 'dragStart',
      position: { x: -41, y: 66 },
      start: { x: -41, y: 66 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    controller.handleInput({
      kind: 'dragEnd',
      position: { x: -38, y: 93 },
      start: { x: -41, y: 66 },
      delta: { x: 3, y: 27 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(getSketchNode(store.getDocument(), 'sketch-1')?.entities['e']).toMatchObject({
      xMm: -41,
      yMm: 66,
    });

    // Tap open end 'e' to select, drag near 'a' (-38, 93) -> snaps 'Snap · node · closes'
    controller.handleInput({
      kind: 'tap',
      position: { x: -41, y: 66 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });
    expect(controller.getSnapshot().selectedPointId).toBe('e');
    expect(controller.canDragSelectionAt({ x: -41, y: 66 })).toBe(true);
    expect(controller.canDragSelectionAt({ x: 200, y: 200 })).toBe(false);

    controller.handleInput({
      kind: 'dragStart',
      position: { x: -41, y: 66 },
      start: { x: -41, y: 66 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 4,
    });
    controller.handleInput({
      kind: 'dragMove',
      position: { x: -37.5, y: 92.6 },
      start: { x: -41, y: 66 },
      delta: { x: 3.5, y: 26.6 },
      modifiers: NO_MODS,
      timestampMs: 5,
    });
    expect(controller.getSnapshot().dragState?.snap).toMatchObject({
      kind: 'point',
      targetId: 'a',
      label: 'Snap · node · closes',
      closesLoop: true,
    });

    // Release -> merges e into a, updates unlocked dim-l4 to 50.00 (still unlocked), closes shape
    controller.handleInput({
      kind: 'dragEnd',
      position: { x: -37.5, y: 92.6 },
      start: { x: -41, y: 66 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 6,
    });
    expect(controller.getSnapshot().lastOutcome).toMatchObject({
      kind: 'merged',
      closedShape: true,
      blocked: false,
      unlockedDimensionIds: [],
    });

    const mergedSketch = getSketchNode(store.getDocument(), 'sketch-1');
    if (!mergedSketch) {
      throw new Error('Missing merged sketch');
    }
    expect(mergedSketch.entities['e']).toBeUndefined();
    expect(mergedSketch.entities['l4']).toMatchObject({ startPointId: 'd', endPointId: 'a' });
    expect(mergedSketch.dimensions['dim-l4']).toMatchObject({ value: 50, locked: false });
    const analysis = detectSketchProfiles(mergedSketch);
    expect(analysis.profiles).toHaveLength(1);
    expect(analysis.profiles[0]?.label).toBe('Profile 1 · closed');

    // Undo restores open chain cleanly in 1 step
    expect(store.undo()).toBe('document');
    expect(getSketchNode(store.getDocument(), 'sketch-1')?.entities['e']).toBeDefined();

    // Locked segment with anchored 'd': blocked move wins over Option A merge & never unlocks dim
    const blockedMerge = setupOpenChainStore(true, solver);
    blockedMerge.store.dispatch(
      addSketchConstraintCommand('sketch-1', { id: 'fix-d', kind: 'fix', entityIds: ['d'] }),
    );
    blockedMerge.controller.handleInput({
      kind: 'tap',
      position: { x: -41, y: 66 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    blockedMerge.controller.handleInput({
      kind: 'dragStart',
      position: { x: -41, y: 66 },
      start: { x: -41, y: 66 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    blockedMerge.controller.handleInput({
      kind: 'dragMove',
      position: { x: -37.5, y: 92.6 },
      start: { x: -41, y: 66 },
      delta: { x: 3.5, y: 26.6 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });
    expect(blockedMerge.controller.getSnapshot().dragState?.blocked).toBe(true);
    expect(blockedMerge.controller.getSnapshot().dragState?.blockerIds).toEqual(['dim-l4']);
    blockedMerge.controller.handleInput({
      kind: 'dragEnd',
      position: { x: -37.5, y: 92.6 },
      start: { x: -41, y: 66 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 4,
    });
    expect(blockedMerge.controller.getSnapshot().lastOutcome).toMatchObject({
      kind: 'moved',
      closedShape: false,
      blocked: true,
      blockerIds: ['dim-l4'],
      unlockedDimensionIds: [],
    });
    const afterBlockedMerge = getSketchNode(blockedMerge.store.getDocument(), 'sketch-1');
    expect(afterBlockedMerge?.entities['e']).toBeDefined();
    expect(afterBlockedMerge?.dimensions['dim-l4']?.locked).toBe(true);
    expect(afterBlockedMerge?.dimensions['dim-l4']?.value).toBe(35.48);
    const ptD = afterBlockedMerge?.entities['d'];
    const ptE = afterBlockedMerge?.entities['e'];
    if (ptD?.kind === 'point' && ptE?.kind === 'point') {
      expect(distanceMm({ x: ptD.xMm, y: ptD.yMm }, { x: ptE.xMm, y: ptE.yMm })).toBeCloseTo(
        35.48,
        1,
      );
    }
    expect(blockedMerge.store.undo()).toBe('document');
    expect(
      getSketchNode(blockedMerge.store.getDocument(), 'sketch-1')?.entities['e'],
    ).toMatchObject({ xMm: -41, yMm: 66 });

    // Rectangle corner drag keeps all 4 corners rectangular and commits as 1 undo step
    const rect = setupRectStore(solver);
    rect.controller.handleInput({
      kind: 'tap',
      position: { x: 40, y: 20 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    rect.controller.handleInput({
      kind: 'dragStart',
      position: { x: 40, y: 20 },
      start: { x: 40, y: 20 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    rect.controller.handleInput({
      kind: 'dragMove',
      position: { x: 70, y: 50 },
      start: { x: 40, y: 20 },
      delta: { x: 30, y: 30 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });
    expect(rect.controller.getSnapshot().dragState?.blocked).toBe(false);
    expect(rect.controller.getSnapshot().dragState?.solvedPositions.p1).toMatchObject({
      x: 70,
      y: 0,
    });
    expect(rect.controller.getSnapshot().dragState?.solvedPositions.p3).toMatchObject({
      x: 0,
      y: 50,
    });
    rect.controller.handleInput({
      kind: 'dragEnd',
      position: { x: 70, y: 50 },
      start: { x: 40, y: 20 },
      delta: { x: 30, y: 30 },
      modifiers: NO_MODS,
      timestampMs: 4,
    });
    const movedRect = getSketchNode(rect.store.getDocument(), 'sketch-1');
    expect(movedRect?.entities['p1']).toMatchObject({ xMm: 70, yMm: 0 });
    expect(movedRect?.entities['p2']).toMatchObject({ xMm: 70, yMm: 50 });
    expect(movedRect?.entities['p3']).toMatchObject({ xMm: 0, yMm: 50 });
    expect(rect.store.undo()).toBe('document');
    const undoneRect = getSketchNode(rect.store.getDocument(), 'sketch-1');
    expect(undoneRect?.entities['p1']).toMatchObject({ xMm: 40, yMm: 0 });
    expect(undoneRect?.entities['p2']).toMatchObject({ xMm: 40, yMm: 20 });
    expect(undoneRect?.entities['p3']).toMatchObject({ xMm: 0, yMm: 20 });

    // Locked Node X/Y dims: blocked at once and dispatches 0 undo steps on lift
    const lockedNode = setupRectStore(solver);
    lockedNode.store.dispatchBatch('Lock p0 X/Y', [
      addSketchDimensionCommand('sketch-1', {
        id: 'dx0',
        kind: 'distance-x',
        entityIds: ['p0'],
        value: 0,
        locked: true,
        reference: false,
        labelOffsetMm: { x: 0, y: -6 },
      }),
      addSketchDimensionCommand('sketch-1', {
        id: 'dy0',
        kind: 'distance-y',
        entityIds: ['p0'],
        value: 0,
        locked: true,
        reference: false,
        labelOffsetMm: { x: -6, y: 0 },
      }),
    ]);
    const historyBefore = lockedNode.store.getHistorySnapshot().canUndo;
    lockedNode.controller.handleInput({
      kind: 'tap',
      position: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    lockedNode.controller.handleInput({
      kind: 'dragStart',
      position: { x: 0, y: 0 },
      start: { x: 0, y: 0 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    lockedNode.controller.handleInput({
      kind: 'dragEnd',
      position: { x: 15, y: 12 },
      start: { x: 0, y: 0 },
      delta: { x: 15, y: 12 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });
    expect(lockedNode.controller.getSnapshot().lastOutcome).toMatchObject({
      kind: 'moved',
      blocked: true,
      reachedMm: { x: 0, y: 0 },
    });
    expect(lockedNode.controller.getSnapshot().lastOutcome?.blockerIds).toEqual(['dx0', 'dy0']);
    const skNode = getSketchNode(lockedNode.store.getDocument(), 'sketch-1') ?? null;
    expect(describeBlockedMove(skNode, ['dx0', 'dy0'], defaultUnitSettings()).hintText).toBe(
      'Blocked: X 0.00 mm on Node 1 holds this node (+1 more)',
    );
    expect(lockedNode.controller.getSnapshot().pendingBlockedFix?.blockerIds).toEqual([
      'dx0',
      'dy0',
    ]);
    expect(lockedNode.controller.applyPendingBlockedFix()).toBe(true);
    const skAfterNodeFix = getSketchNode(lockedNode.store.getDocument(), 'sketch-1');
    expect(skAfterNodeFix?.dimensions['dx0']).toMatchObject({ locked: false, reference: true });
    expect(skAfterNodeFix?.dimensions['dy0']).toMatchObject({ locked: true, reference: false });
    expect(skAfterNodeFix?.entities['p0']).toMatchObject({ xMm: 15, yMm: 0 });
    expect(lockedNode.store.undo()).toBe('document');
    expect(
      getSketchNode(lockedNode.store.getDocument(), 'sketch-1')?.dimensions['dx0'],
    ).toMatchObject({ locked: true, reference: false, value: 0 });
    expect(getSketchNode(lockedNode.store.getDocument(), 'sketch-1')?.entities['p0']).toMatchObject(
      { xMm: 0, yMm: 0 },
    );
    expect(lockedNode.store.getHistorySnapshot().canUndo).toBe(historyBefore);

    // Blocked-move Q6.1 fix: locked length -> reference (1 undo restores pre-drag rect) & H -> removed
    const fixRect = setupRectStore(solver);
    fixRect.store.dispatch(
      addSketchConstraintCommand('sketch-1', { id: 'fix0', kind: 'fix', entityIds: ['p0'] }),
    );
    fixRect.store.dispatch(
      addSketchDimensionCommand('sketch-1', {
        id: 'd-w',
        kind: 'length',
        entityIds: ['l0'],
        value: 40,
        locked: true,
        reference: false,
        labelOffsetMm: { x: 20, y: -6 },
      }),
    );
    const skRectBefore = getSketchNode(fixRect.store.getDocument(), 'sketch-1') ?? null;
    expect(describeBlockedMove(skRectBefore, ['d-w'], defaultUnitSettings())).toMatchObject({
      hintText: 'Blocked: 40.00 mm on Line 1 holds this node',
      promptHighlight: '40.00 mm',
      promptSuffix: ' a reference dimension?',
    });
    runIdleDrag(fixRect.controller, { x: 40, y: 20 }, { x: 60, y: 35 });
    expect(fixRect.controller.getSnapshot().pendingBlockedFix?.blockerIds).toEqual(['d-w']);
    fixRect.controller.dismissPendingBlockedFix();
    expect(fixRect.controller.getSnapshot().pendingBlockedFix).toBeNull();
    expect(getSketchNode(fixRect.store.getDocument(), 'sketch-1')?.dimensions['d-w']?.locked).toBe(
      true,
    );
    runIdleDrag(fixRect.controller, { x: 40, y: 35 }, { x: 60, y: 45 }, 10);
    expect(fixRect.controller.applyPendingBlockedFix()).toBe(true);
    const skRectFixed = getSketchNode(fixRect.store.getDocument(), 'sketch-1');
    expect(skRectFixed?.dimensions['d-w']).toMatchObject({
      locked: false,
      reference: true,
      value: 60,
    });
    expect(skRectFixed?.entities['p2']).toMatchObject({ xMm: 60, yMm: 45 });
    expect(fixRect.store.undo()).toBe('document');
    expect(getSketchNode(fixRect.store.getDocument(), 'sketch-1')?.dimensions['d-w']).toMatchObject(
      { locked: true, reference: false, value: 40 },
    );
    expect(getSketchNode(fixRect.store.getDocument(), 'sketch-1')?.entities['p2']).toMatchObject({
      xMm: 40,
      yMm: 35,
    });

    const fixH = setupRectStore(solver);
    fixH.store.dispatchBatch('Single horizontal line', [
      addNodeCommand({
        id: 'sketch-h',
        kind: 'sketch',
        name: 'Sketch H',
        parentId: fixH.store.getDocument().activeComponentId,
        visible: true,
        locked: false,
        planeId:
          Object.keys(fixH.store.getDocument().nodes).find(
            (id) => fixH.store.getDocument().nodes[id]?.kind === 'plane',
          ) ?? '',
        entities: {
          p0: { id: 'p0', kind: 'point', xMm: 0, yMm: 0, construction: false },
          p1: { id: 'p1', kind: 'point', xMm: 40, yMm: 0, construction: false },
          l0: { id: 'l0', kind: 'line', startPointId: 'p0', endPointId: 'p1', construction: false },
        },
        dimensions: {},
        constraints: {
          fix0: { id: 'fix0', kind: 'fix', entityIds: ['p0'] },
          h0: { id: 'h0', kind: 'horizontal', entityIds: ['l0'] },
        },
      }),
      setActiveSketchCommand('sketch-h'),
    ]);
    const skH = getSketchNode(fixH.store.getDocument(), 'sketch-h') ?? null;
    expect(describeBlockedMove(skH, ['h0'], defaultUnitSettings())).toMatchObject({
      hintText: 'Blocked: Horizontal on Line 1 holds this node',
      promptHighlight: 'Horizontal',
      promptSuffix: ' on Line 1?',
    });
    runIdleDrag(fixH.controller, { x: 40, y: 0 }, { x: 55, y: 12 });
    expect(fixH.controller.getSnapshot().pendingBlockedFix?.blockerIds).toEqual(['h0']);
    expect(fixH.controller.applyPendingBlockedFix()).toBe(true);
    const skHFixed = getSketchNode(fixH.store.getDocument(), 'sketch-h');
    expect(skHFixed?.constraints['h0']).toBeUndefined();
    expect(skHFixed?.entities['p1']).toMatchObject({ xMm: 55, yMm: 12 });
    expect(fixH.store.undo()).toBe('document');
    expect(getSketchNode(fixH.store.getDocument(), 'sketch-h')?.constraints['h0']).toBeDefined();
    expect(getSketchNode(fixH.store.getDocument(), 'sketch-h')?.entities['p1']).toMatchObject({
      xMm: 40,
      yMm: 0,
    });

    // Frame throttling (1 solve per rAF) and dragCancel (Esc) restore
    const scheduled = new Map<number, () => void>();
    let nextHandle = 1;
    let solveCalls = 0;
    const countingSolver: SketchSolver = {
      solve: (input) => {
        solveCalls += 1;
        return solver.solve(input);
      },
    };
    const throttled = setupRectStore(countingSolver, {
      requestFrame: (cb) => {
        const h = nextHandle++;
        scheduled.set(h, cb);
        return h;
      },
      cancelFrame: (h) => {
        scheduled.delete(h);
      },
    });
    throttled.controller.handleInput({
      kind: 'tap',
      position: { x: 40, y: 20 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    throttled.controller.handleInput({
      kind: 'dragStart',
      position: { x: 40, y: 20 },
      start: { x: 40, y: 20 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    const callsAfterStart = solveCalls;
    for (let i = 1; i <= 5; i += 1) {
      throttled.controller.handleInput({
        kind: 'dragMove',
        position: { x: 40 + i * 5, y: 20 + i * 5 },
        start: { x: 40, y: 20 },
        delta: { x: 5, y: 5 },
        modifiers: NO_MODS,
        timestampMs: 2 + i,
      });
    }
    expect(solveCalls).toBe(callsAfterStart);
    expect(scheduled.size).toBe(1);
    for (const cb of [...scheduled.values()]) cb();
    expect(solveCalls).toBe(callsAfterStart + 1);
    expect(throttled.controller.getSnapshot().dragState?.currentMm).toEqual({ x: 65, y: 45 });
    throttled.controller.handleInput({
      kind: 'dragCancel',
      position: { x: 65, y: 45 },
      start: { x: 40, y: 20 },
      modifiers: NO_MODS,
      timestampMs: 10,
    });
    expect(throttled.controller.getSnapshot().dragState).toBeNull();
    expect(getSketchNode(throttled.store.getDocument(), 'sketch-1')?.entities['p2']).toMatchObject({
      xMm: 40,
      yMm: 20,
    });

    // Hover tracking
    const hover = setupOpenChainStore(false, solver);
    expect(hover.controller.getSnapshot().hoveredPointId).toBeNull();
    hover.controller.handleInput({
      kind: 'hover',
      position: { x: -41, y: 66 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    expect(hover.controller.getSnapshot().hoveredPointId).toBe('e');
    hover.controller.handleInput({
      kind: 'hover',
      position: { x: 200, y: 200 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(hover.controller.getSnapshot().hoveredPointId).toBeNull();
    hover.controller.handleInput({
      kind: 'hover',
      position: { x: -38, y: 93 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });
    expect(hover.controller.getSnapshot().hoveredPointId).toBe('a');
    hover.controller.handleInput({ kind: 'hoverEnd', timestampMs: 4 });
    expect(hover.controller.getSnapshot().hoveredPointId).toBeNull();

    // Broken constraints: removes Horizontal when merge makes it impossible, keeps others
    const brokenSketch = {
      id: 's',
      kind: 'sketch',
      entities: {
        p0: { id: 'p0', kind: 'point', xMm: 0, yMm: 20, construction: false },
        p1: { id: 'p1', kind: 'point', xMm: 30, yMm: 20, construction: false },
        p2: { id: 'p2', kind: 'point', xMm: 30, yMm: 0, construction: false },
        p3: { id: 'p3', kind: 'point', xMm: 0, yMm: 0, construction: false },
        l0: { id: 'l0', kind: 'line', startPointId: 'p0', endPointId: 'p1', construction: false },
        l1: { id: 'l1', kind: 'line', startPointId: 'p1', endPointId: 'p2', construction: false },
        l2: { id: 'l2', kind: 'line', startPointId: 'p2', endPointId: 'p3', construction: false },
      },
      dimensions: {},
      constraints: {
        h0: { id: 'h0', kind: 'horizontal', entityIds: ['l0'] },
        v1: { id: 'v1', kind: 'vertical', entityIds: ['l1'] },
        h2: { id: 'h2', kind: 'horizontal', entityIds: ['l2'] },
      },
    } as unknown as SketchNode;
    expect(findConstraintsBrokenByMove(brokenSketch, 'p3', { x: 0, y: 20 })).toEqual(['h2']);
    expect(buildMergeOpenEndsCommands(brokenSketch, 'p3', 'p0').removedConstraintIds).toEqual([
      'h2',
    ]);
    expect(findConstraintsBrokenByMove(brokenSketch, 'p3', { x: -10, y: 0 })).toEqual([]);

    // Idle profile hover: outer ring highlights, inner hole stays unfilled (hoveredProfileId = null)
    const holedDoc = createDocument();
    const holedHoverStore = createDocumentStore(holedDoc);
    const holedHoverSketchId = 'sketch-1';
    const holedPlaneId =
      Object.keys(holedDoc.nodes).find((id) => holedDoc.nodes[id]?.kind === 'plane') ?? '';
    holedHoverStore.dispatchBatch('Init holed sketch', [
      addNodeCommand({
        id: holedHoverSketchId,
        kind: 'sketch',
        name: 'Sketch 1',
        parentId: holedDoc.activeComponentId,
        visible: true,
        locked: false,
        planeId: holedPlaneId,
        entities: {},
        dimensions: {},
        constraints: {},
      }),
      setActiveSketchCommand(holedHoverSketchId),
    ]);
    const pts = [
      { id: 'hp0', x: 0, y: 0 },
      { id: 'hp1', x: 30, y: 0 },
      { id: 'hp2', x: 30, y: 20 },
      { id: 'hp3', x: 0, y: 20 },
      { id: 'hc0', x: 15, y: 10 },
    ];
    for (const pt of pts) {
      holedHoverStore.dispatch(
        addSketchEntityCommand(holedHoverSketchId, {
          id: pt.id,
          kind: 'point',
          xMm: pt.x,
          yMm: pt.y,
          construction: false,
        }),
      );
    }
    for (const [id, a, b] of [
      ['hl0', 'hp0', 'hp1'],
      ['hl1', 'hp1', 'hp2'],
      ['hl2', 'hp2', 'hp3'],
      ['hl3', 'hp3', 'hp0'],
    ] as const) {
      holedHoverStore.dispatch(
        addSketchEntityCommand(holedHoverSketchId, {
          id,
          kind: 'line',
          startPointId: a,
          endPointId: b,
          construction: false,
        }),
      );
    }
    holedHoverStore.dispatch(
      addSketchEntityCommand(holedHoverSketchId, {
        id: 'hcir',
        kind: 'circle',
        centerPointId: 'hc0',
        diameterMm: 10,
        construction: false,
      }),
    );
    const holedHoverCtrl = createIdleNodeController({
      store: holedHoverStore,
      projectToSketch: (pt) => pt,
      snap: (pt) => ({ kind: 'none', positionMm: pt }),
      getViewScalePxPerMm: () => 4,
    });
    holedHoverCtrl.handleInput({
      kind: 'hover',
      position: { x: 5, y: 10 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    expect(holedHoverCtrl.getSnapshot().hoveredProfileId).not.toBeNull();
    holedHoverCtrl.handleInput({
      kind: 'hover',
      position: { x: 19, y: 10 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(holedHoverCtrl.getSnapshot().hoveredProfileId).toBeNull();
  });

  it('refuses dragging a reference point', () => {
    const doc = createDocument();
    const xyId = findBasePlaneId(doc, 'XY') ?? '';
    const store = createDocumentStore(doc);
    store.dispatch(createSketchCommand({ id: 'sk-ref', planeId: xyId }));
    store.dispatch(
      addSketchEntityCommand('sk-ref', {
        id: 'rp0',
        kind: 'point',
        xMm: 0,
        yMm: 0,
        construction: false,
        reference: true,
      }),
    );
    const ctrl = createIdleNodeController({
      store,
      projectToSketch: (pt) => pt,
      snap: (pt) => ({ kind: 'none', positionMm: pt }),
      getViewScalePxPerMm: () => 4,
    });
    ctrl.handleInput({ kind: 'tap', position: { x: 0, y: 0 }, modifiers: NO_MODS, timestampMs: 1 });
    expect(ctrl.getSnapshot().selectedPointId).toBe('rp0');
    expect(ctrl.canDragSelectionAt({ x: 0, y: 0 })).toBe(false);
    ctrl.handleInput({
      kind: 'dragStart',
      position: { x: 0, y: 0 },
      start: { x: 0, y: 0 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(ctrl.getSnapshot().dragState).toBeNull();
  });
});
