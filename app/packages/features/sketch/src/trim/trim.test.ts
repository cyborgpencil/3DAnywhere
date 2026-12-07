import {
  addNodeCommand,
  addSketchConstraintCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createToolManager,
  createToolRegistry,
  getSketchNode,
  setActiveSketchCommand,
  type InputModifiers,
  type SketchNode,
} from '@3da/core';
import {
  DEFAULT_SNAP_SETTINGS,
  applySolveResultToSketch,
  createFakeSolver,
  createToolSolverFacade,
  initPlanegcsSolver,
  pickSketchEntity,
  snapPoint,
} from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import { TRIM_TOOL_ID, createTrimTool } from './tool';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };
const SHIFT_MODS: InputModifiers = { shift: true, ctrl: false, alt: false, meta: false };

function setupTrimHarness() {
  let seq = 0;
  const nextId = () => {
    seq += 1;
    return `id-${String(seq)}`;
  };
  const doc = createDocument({ idGenerator: nextId });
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
  store.dispatchBatch('Init', [addNodeCommand(sketch), setActiveSketchCommand('sketch-1')]);

  const solver = createFakeSolver();
  const manager = createToolManager({
    store,
    registry: createToolRegistry([createTrimTool()]),
    nextId,
    projectToSketch: (pt) => ({ x: pt.x, y: pt.y }),
    snap: (pt, options) =>
      snapPoint({
        pointMm: pt,
        sketch: getSketchNode(store.getDocument(), 'sketch-1') ?? null,
        settings: DEFAULT_SNAP_SETTINGS,
        viewScalePxPerMm: 1,
        options,
      }),
    pick: (pt) => pickSketchEntity(getSketchNode(store.getDocument(), 'sketch-1') ?? null, pt, 4),
    solver: createToolSolverFacade(solver, () => store.getDocument()),
  });

  return { store, manager };
}

function seedCrossingLines(store: ReturnType<typeof setupTrimHarness>['store']): void {
  store.dispatchBatch('Seed crossing sketch', [
    addSketchEntityCommand('sketch-1', {
      id: 'pA',
      kind: 'point',
      xMm: -20,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'pB',
      kind: 'point',
      xMm: 20,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'pC',
      kind: 'point',
      xMm: 0,
      yMm: -20,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'pD',
      kind: 'point',
      xMm: 0,
      yMm: 20,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'pE',
      kind: 'point',
      xMm: 10,
      yMm: -20,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'pF',
      kind: 'point',
      xMm: 10,
      yMm: 20,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'lH',
      kind: 'line',
      startPointId: 'pA',
      endPointId: 'pB',
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'lV1',
      kind: 'line',
      startPointId: 'pC',
      endPointId: 'pD',
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'lV2',
      kind: 'line',
      startPointId: 'pE',
      endPointId: 'pF',
      construction: false,
    }),
  ]);
}

describe('sketch.trim tool session', () => {
  it('highlights removable overhang on hover, trims immediately on tap while staying active, and leaves cleanly on Esc', () => {
    const { store, manager } = setupTrimHarness();
    seedCrossingLines(store);
    manager.activate(TRIM_TOOL_ID);

    manager.handleInput({
      kind: 'hover',
      position: { x: -12, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    const pv = manager.getSnapshot().preview;
    expect(pv?.label).toBe('Remove 1 piece');
    expect(pv?.segments).toHaveLength(1);
    expect(pv?.segments[0]?.tone).toBe('remove');
    expect(pv?.points).toHaveLength(1);

    manager.handleInput({
      kind: 'tap',
      position: { x: -12, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    // Stays active for repeat cuts
    expect(manager.getSnapshot().activeToolId).toBe(TRIM_TOOL_ID);
    const sk = getSketchNode(store.getDocument(), 'sketch-1');
    const lH = sk?.entities['lH'];
    expect(lH?.kind).toBe('line');
    if (lH?.kind === 'line') {
      const startPt = sk?.entities[lH.startPointId];
      expect(startPt?.kind === 'point' ? startPt.xMm : null).toBe(0);
    }

    // Undo restores exact prior endpoints in 1 step
    expect(manager.stepBack()).toBe('document');
    const restored = getSketchNode(store.getDocument(), 'sketch-1');
    expect(restored?.entities['lH']).toMatchObject({ startPointId: 'pA', endPointId: 'pB' });

    expect(manager.getSnapshot().canLeave).toBe('ok');
    manager.deactivate();
    expect(manager.getSnapshot().activeToolId).toBeNull();
  });

  it('temporarily switches to Extend while Shift is held and supports Mode: Extend', () => {
    const { store, manager } = setupTrimHarness();
    store.dispatchBatch('Seed gap to extend', [
      addSketchEntityCommand('sketch-1', {
        id: 'p1',
        kind: 'point',
        xMm: 0,
        yMm: 0,
        construction: false,
      }),
      addSketchEntityCommand('sketch-1', {
        id: 'p2',
        kind: 'point',
        xMm: 10,
        yMm: 0,
        construction: false,
      }),
      addSketchEntityCommand('sketch-1', {
        id: 'w1',
        kind: 'point',
        xMm: 25,
        yMm: -15,
        construction: false,
      }),
      addSketchEntityCommand('sketch-1', {
        id: 'w2',
        kind: 'point',
        xMm: 25,
        yMm: 15,
        construction: false,
      }),
      addSketchEntityCommand('sketch-1', {
        id: 'ln',
        kind: 'line',
        startPointId: 'p1',
        endPointId: 'p2',
        construction: false,
      }),
      addSketchEntityCommand('sketch-1', {
        id: 'wall',
        kind: 'line',
        startPointId: 'w1',
        endPointId: 'w2',
        construction: false,
      }),
    ]);

    manager.activate(TRIM_TOOL_ID);
    manager.handleInput({
      kind: 'hover',
      position: { x: 9, y: 0 },
      modifiers: SHIFT_MODS,
      timestampMs: 1,
    });
    const pv = manager.getSnapshot().preview;
    expect(pv?.label).toBe('Extend 1 end');
    expect(pv?.segments[0]?.tone).toBe('extend');
    expect(pv?.segments[0]?.dashed).toBe(true);
    expect(manager.getSnapshot().paramValues.mode?.value).toBe('extend');

    manager.handleInput({
      kind: 'tap',
      position: { x: 9, y: 0 },
      modifiers: SHIFT_MODS,
      timestampMs: 2,
    });
    const sk = getSketchNode(store.getDocument(), 'sketch-1');
    const ln = sk?.entities['ln'];
    expect(ln?.kind).toBe('line');
    if (ln?.kind === 'line') {
      const endPt = sk?.entities[ln.endPointId];
      expect(endPt?.kind === 'point' ? endPt.xMm : null).toBe(25);
    }

    // Also test explicit mode = 'extend'
    manager.stepBack();
    manager.setParam('mode', 'extend');
    manager.handleInput({
      kind: 'tap',
      position: { x: 9, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });
    const sk2 = getSketchNode(store.getDocument(), 'sketch-1');
    const ln2 = sk2?.entities['ln'];
    if (ln2?.kind === 'line') {
      expect(sk2?.entities[ln2.endPointId]).toMatchObject({ xMm: 25, yMm: 0 });
    }
  });

  it('commits a multi-piece Drag across sweep as a single undo step', () => {
    const { store, manager } = setupTrimHarness();
    seedCrossingLines(store);
    manager.activate(TRIM_TOOL_ID);
    manager.setParam('remove', 'drag-across');

    manager.handleInput({
      kind: 'dragStart',
      position: { x: -12, y: 0 },
      start: { x: -12, y: 0 },
      delta: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    manager.handleInput({
      kind: 'dragMove',
      position: { x: 16, y: 0 },
      start: { x: -12, y: 0 },
      delta: { x: 28, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(manager.getSnapshot().preview?.label).toBe('Remove 2 pieces');

    manager.handleInput({
      kind: 'dragEnd',
      position: { x: 16, y: 0 },
      start: { x: -12, y: 0 },
      delta: { x: 28, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 3,
    });
    const sk = getSketchNode(store.getDocument(), 'sketch-1');
    const lH = sk?.entities['lH'];
    expect(lH?.kind).toBe('line');
    if (lH?.kind === 'line') {
      expect(sk?.entities[lH.startPointId]).toMatchObject({ xMm: 0, yMm: 0 });
      expect(sk?.entities[lH.endPointId]).toMatchObject({ xMm: 10, yMm: 0 });
    }
    expect(manager.stepBack()).toBe('document');
    const undone = getSketchNode(store.getDocument(), 'sketch-1');
    expect(undone?.entities['lH']).toMatchObject({ startPointId: 'pA', endPointId: 'pB' });
  });

  it('solves cleanly with real planegcs after trimming constrained crossing geometry', async () => {
    const { store, manager } = setupTrimHarness();
    seedCrossingLines(store);
    store.dispatchBatch('Constrain lines', [
      addSketchConstraintCommand('sketch-1', { id: 'cH', kind: 'horizontal', entityIds: ['lH'] }),
      addSketchConstraintCommand('sketch-1', { id: 'cV1', kind: 'vertical', entityIds: ['lV1'] }),
      addSketchConstraintCommand('sketch-1', { id: 'cFix', kind: 'fix', entityIds: ['pC'] }),
    ]);

    manager.activate(TRIM_TOOL_ID);
    manager.handleInput({
      kind: 'tap',
      position: { x: -12, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });

    const realSolver = await initPlanegcsSolver();
    const sk = getSketchNode(store.getDocument(), 'sketch-1');
    expect(sk).toBeDefined();
    if (!sk) return;
    const res = realSolver.solve({
      entities: sk.entities,
      constraints: sk.constraints,
      dimensions: sk.dimensions,
    });
    expect(res.ok).toBe(true);
    expect(res.conflicts).toEqual([]);
    const solvedSketch = applySolveResultToSketch(sk, res);
    const lH = solvedSketch.entities['lH'];
    if (lH?.kind === 'line') {
      expect(solvedSketch.entities[lH.startPointId]).toMatchObject({ xMm: 0, yMm: 0 });
    }
  });
});
