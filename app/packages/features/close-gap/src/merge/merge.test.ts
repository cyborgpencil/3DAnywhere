import {
  addNodeCommand,
  addSketchDimensionCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  getSketchNode,
  setActiveSketchCommand,
  type InputModifiers,
  type SketchNode,
} from '@3da/core';
import { DEFAULT_SNAP_SETTINGS, detectSketchProfiles, snapPoint } from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import { buildMergeOpenEndsCommands, findConstraintsBrokenByMove } from './commands';
import { createIdleNodeController } from './idleController';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

function setupOpenChainStore(lockLastSegment: boolean) {
  const doc = createDocument();
  const store = createDocumentStore(doc);
  const planeId = Object.keys(doc.nodes).find((id) => doc.nodes[id]?.kind === 'plane') ?? '';
  const sketch: SketchNode = {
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
  };
  store.dispatchBatch('Init open chain', [
    addNodeCommand(sketch),
    setActiveSketchCommand('sketch-1'),
    addSketchEntityCommand('sketch-1', {
      id: 'a',
      kind: 'point',
      xMm: -38,
      yMm: 93,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'b',
      kind: 'point',
      xMm: 72,
      yMm: 93,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'c',
      kind: 'point',
      xMm: 102,
      yMm: 53,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'd',
      kind: 'point',
      xMm: -8,
      yMm: 53,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'e',
      kind: 'point',
      xMm: -41,
      yMm: 66,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'l1',
      kind: 'line',
      startPointId: 'a',
      endPointId: 'b',
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'l2',
      kind: 'line',
      startPointId: 'b',
      endPointId: 'c',
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'l3',
      kind: 'line',
      startPointId: 'c',
      endPointId: 'd',
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'l4',
      kind: 'line',
      startPointId: 'd',
      endPointId: 'e',
      construction: false,
    }),
    addSketchDimensionCommand('sketch-1', {
      id: 'dim-l4',
      kind: 'length',
      entityIds: ['l4'],
      value: 35.48,
      locked: lockLastSegment,
      reference: false,
      labelOffsetMm: { x: 0, y: 4 },
    }),
  ]);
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
  });
  return { store, controller };
}

describe('close-gap Option A and idle node selection/drag', () => {
  it('merges open ends, unlocks dragged locked segment, tracks hover, and drops broken constraints only', () => {
    const { store, controller } = setupOpenChainStore(false);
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

    // Tap open end 'e' to select
    controller.handleInput({
      kind: 'tap',
      position: { x: -41, y: 66 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });
    expect(controller.getSnapshot().selectedPointId).toBe('e');
    expect(controller.canDragSelectionAt({ x: -41, y: 66 })).toBe(true);
    expect(controller.canDragSelectionAt({ x: 200, y: 200 })).toBe(false);

    // Drag 'e' near 'a' (-38, 93) -> snaps 'Snap · node · closes'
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

    // Undo restores open chain cleanly
    expect(store.undo()).toBe('document');
    expect(getSketchNode(store.getDocument(), 'sketch-1')?.entities['e']).toBeDefined();

    // Dragging a locked segment's node unlocks it and moves cleanly
    const locked = setupOpenChainStore(true);
    locked.controller.handleInput({
      kind: 'tap',
      position: { x: -41, y: 66 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    locked.controller.handleInput({
      kind: 'dragStart',
      position: { x: -41, y: 66 },
      start: { x: -41, y: 66 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(locked.controller.getSnapshot().dragState?.willUnlockDimensionIds).toEqual(['dim-l4']);
    locked.controller.handleInput({
      kind: 'dragEnd',
      position: { x: -40, y: 75 },
      start: { x: -41, y: 66 },
      delta: { x: 1, y: 9 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });
    expect(locked.controller.getSnapshot().lastOutcome).toMatchObject({
      kind: 'moved',
      unlockedDimensionIds: ['dim-l4'],
    });
    const movedSketch = getSketchNode(locked.store.getDocument(), 'sketch-1');
    expect(movedSketch?.entities['e']).toMatchObject({ xMm: -40, yMm: 75 });
    expect(movedSketch?.dimensions['dim-l4']?.locked).toBe(false);
    expect(movedSketch?.dimensions['dim-l4']?.value).toBeCloseTo(38.833, 2);

    locked.controller.handleInput({
      kind: 'tap',
      position: { x: 250, y: 250 },
      modifiers: NO_MODS,
      timestampMs: 4,
    });
    expect(locked.controller.getSnapshot().selectedPointId).toBeNull();

    // Hover tracking
    const hover = setupOpenChainStore(false);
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
});
