import {
  addNodeCommand,
  addSketchConstraintCommand,
  addSketchDimensionCommand,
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
  createToolSolverFacade,
  initPlanegcsSolver,
  measureDimensionValue,
  pickSketchEntity,
  pointToLineDistanceMm,
  type SketchSolver,
} from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import { DIMENSION_TOOL_ID, createDimensionTool } from './tool';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

function tap(x: number, y: number, timestampMs = 1) {
  return { kind: 'tap' as const, position: { x, y }, modifiers: NO_MODS, timestampMs };
}

function setupReferenceHarness(solver: SketchSolver) {
  let seq = 0;
  const nextId = () => {
    seq += 1;
    return `refdim-${String(seq)}`;
  };
  const doc = createDocument({ idGenerator: nextId });
  const store = createDocumentStore(doc);
  const planeId = Object.keys(doc.nodes).find((id) => doc.nodes[id]?.kind === 'plane') ?? '';
  const sketch: SketchNode = {
    id: 'sk-ref',
    kind: 'sketch',
    name: 'Sketch 2',
    parentId: doc.activeComponentId,
    visible: true,
    locked: false,
    planeId,
    entities: {},
    dimensions: {},
    constraints: {},
  };
  store.dispatchBatch('Init reference sketch', [
    addNodeCommand(sketch),
    setActiveSketchCommand('sk-ref'),
    // 60 x 40 reference rectangle
    addSketchEntityCommand('sk-ref', {
      id: 'rp0',
      kind: 'point',
      xMm: 0,
      yMm: 0,
      construction: false,
      reference: true,
    }),
    addSketchEntityCommand('sk-ref', {
      id: 'rp1',
      kind: 'point',
      xMm: 60,
      yMm: 0,
      construction: false,
      reference: true,
    }),
    addSketchEntityCommand('sk-ref', {
      id: 'rp2',
      kind: 'point',
      xMm: 60,
      yMm: 40,
      construction: false,
      reference: true,
    }),
    addSketchEntityCommand('sk-ref', {
      id: 'rp3',
      kind: 'point',
      xMm: 0,
      yMm: 40,
      construction: false,
      reference: true,
    }),
    addSketchEntityCommand('sk-ref', {
      id: 'rlBottom',
      kind: 'line',
      startPointId: 'rp0',
      endPointId: 'rp1',
      construction: false,
      reference: true,
    }),
    addSketchEntityCommand('sk-ref', {
      id: 'rlRight',
      kind: 'line',
      startPointId: 'rp1',
      endPointId: 'rp2',
      construction: false,
      reference: true,
    }),
    addSketchEntityCommand('sk-ref', {
      id: 'rlTop',
      kind: 'line',
      startPointId: 'rp2',
      endPointId: 'rp3',
      construction: false,
      reference: true,
    }),
    addSketchEntityCommand('sk-ref', {
      id: 'rlLeft',
      kind: 'line',
      startPointId: 'rp3',
      endPointId: 'rp0',
      construction: false,
      reference: true,
    }),
    // User vertical sketch line at x = 20, y = 8..32 (with auto vertical constraint)
    addSketchEntityCommand('sk-ref', {
      id: 'up0',
      kind: 'point',
      xMm: 20,
      yMm: 8,
      construction: false,
    }),
    addSketchEntityCommand('sk-ref', {
      id: 'up1',
      kind: 'point',
      xMm: 20,
      yMm: 32,
      construction: false,
    }),
    addSketchEntityCommand('sk-ref', {
      id: 'ul1',
      kind: 'line',
      startPointId: 'up0',
      endPointId: 'up1',
      construction: false,
    }),
    addSketchConstraintCommand('sk-ref', {
      id: 'cv1',
      kind: 'vertical',
      entityIds: ['ul1'],
    }),
    // User unconstrained tilted sketch line at (38, 10) -> (42, 30)
    addSketchEntityCommand('sk-ref', {
      id: 'up2',
      kind: 'point',
      xMm: 38,
      yMm: 10,
      construction: false,
    }),
    addSketchEntityCommand('sk-ref', {
      id: 'up3',
      kind: 'point',
      xMm: 42,
      yMm: 30,
      construction: false,
    }),
    addSketchEntityCommand('sk-ref', {
      id: 'ul2',
      kind: 'line',
      startPointId: 'up2',
      endPointId: 'up3',
      construction: false,
    }),
  ]);

  const manager = createToolManager({
    store,
    registry: createToolRegistry([createDimensionTool()]),
    nextId,
    projectToSketch: (pt) => ({ x: pt.x, y: pt.y }),
    pick: (pt) => pickSketchEntity(getSketchNode(store.getDocument(), 'sk-ref') ?? null, pt, 4),
    solver: createToolSolverFacade(solver, () => store.getDocument()),
  });
  return { store, manager };
}

describe('Offset Approach C: Dimension to reference line or point', () => {
  it('solves driving distance between sketch line and reference line in either pick order while keeping reference fixed', async () => {
    const solver = await initPlanegcsSolver({ useDefaultLocateFile: true });
    try {
      // Order 1: sketch vertical line ul1 -> reference left edge rlLeft
      const { store, manager } = setupReferenceHarness(solver);
      manager.activate(DIMENSION_TOOL_ID);
      manager.handleInput(tap(20, 20, 1));
      manager.handleInput(tap(0, 20, 2));

      const snap = manager.getSnapshot();
      expect(snap.paramValues.isReferenceTarget?.value).toBe('true');
      expect(snap.paramValues.fromPick?.value).toBe('Line 1');
      expect(snap.paramValues.toPick?.value).toBe('🔒 Ref · left edge');
      expect(snap.paramValues.value?.value).toBeCloseTo(20, 2);

      manager.setParam('value', 8);
      expect(manager.getSnapshot().preview?.overConstraint).toBeUndefined();
      expect(manager.apply()).toBe(true);

      const sk1 = getSketchNode(store.getDocument(), 'sk-ref');
      expect(sk1?.entities.rp0).toMatchObject({ xMm: 0, yMm: 0 });
      expect(sk1?.entities.rp3).toMatchObject({ xMm: 0, yMm: 40 });
      expect(sk1?.entities.up0).toMatchObject({ xMm: 8 });
      expect(sk1?.entities.up1).toMatchObject({ xMm: 8 });

      // Order 2: reference right edge rlRight -> unconstrained sketch line ul2
      manager.handleInput(tap(60, 20, 3));
      expect(manager.getSnapshot().paramValues.mode?.value).toBe('none');
      manager.handleInput(tap(40, 20, 4));
      const snap2 = manager.getSnapshot();
      expect(snap2.paramValues.isReferenceTarget?.value).toBe('true');
      expect(snap2.paramValues.fromPick?.value).toBe('Line 2');
      expect(snap2.paramValues.toPick?.value).toBe('🔒 Ref · right edge');

      manager.setParam('value', 8);
      expect(manager.apply()).toBe(true);

      const sk2 = getSketchNode(store.getDocument(), 'sk-ref');
      expect(sk2?.entities.rp1).toMatchObject({ xMm: 60, yMm: 0 });
      expect(sk2?.entities.rp2).toMatchObject({ xMm: 60, yMm: 40 });
      const p2 = sk2?.entities.up2;
      const p3 = sk2?.entities.up3;
      expect(p2?.kind === 'point' ? p2.xMm : 0).toBeCloseTo(52, 2);
      expect(p3?.kind === 'point' ? p3.xMm : 0).toBeCloseTo(52, 2);
    } finally {
      solver.dispose();
    }
  });

  it('solves driving distance between sketch line and reference point in either pick order while keeping reference fixed', async () => {
    const solver = await initPlanegcsSolver({ useDefaultLocateFile: true });
    try {
      // Order 1: reference point rp0 (0, 0) -> sketch line ul1 (x=20)
      const h1 = setupReferenceHarness(solver);
      h1.manager.activate(DIMENSION_TOOL_ID);
      h1.manager.handleInput(tap(0, 0, 1));
      h1.manager.handleInput(tap(20, 20, 2));
      expect(h1.manager.getSnapshot().paramValues.isReferenceTarget?.value).toBe('true');
      expect(h1.manager.getSnapshot().paramValues.fromPick?.value).toBe('Line 1');
      expect(h1.manager.getSnapshot().paramValues.toPick?.value).toBe('🔒 Ref · corner 1');
      h1.manager.setParam('value', 8);
      expect(h1.manager.apply()).toBe(true);

      const sk1 = getSketchNode(h1.store.getDocument(), 'sk-ref');
      expect(sk1?.entities.rp0).toMatchObject({ xMm: 0, yMm: 0 });
      const a1 = sk1?.entities.up0;
      const b1 = sk1?.entities.up1;
      if (a1?.kind !== 'point' || b1?.kind !== 'point') throw new Error('expected points');
      expect(
        pointToLineDistanceMm({ x: 0, y: 0 }, { x: a1.xMm, y: a1.yMm }, { x: b1.xMm, y: b1.yMm }),
      ).toBeCloseTo(8, 2);

      // Order 2: sketch line ul1 (x=20) -> reference point rp0 (0, 0)
      const h2 = setupReferenceHarness(solver);
      h2.manager.activate(DIMENSION_TOOL_ID);
      h2.manager.handleInput(tap(20, 20, 1));
      h2.manager.handleInput(tap(0, 0, 2));
      expect(h2.manager.getSnapshot().paramValues.fromPick?.value).toBe('Line 1');
      expect(h2.manager.getSnapshot().paramValues.toPick?.value).toBe('🔒 Ref · corner 1');
      h2.manager.setParam('value', 10);
      expect(h2.manager.apply()).toBe(true);

      const sk2 = getSketchNode(h2.store.getDocument(), 'sk-ref');
      expect(sk2?.entities.rp0).toMatchObject({ xMm: 0, yMm: 0 });
      const a2 = sk2?.entities.up0;
      const b2 = sk2?.entities.up1;
      if (a2?.kind !== 'point' || b2?.kind !== 'point') throw new Error('expected points');
      expect(
        pointToLineDistanceMm({ x: 0, y: 0 }, { x: a2.xMm, y: a2.yMm }, { x: b2.xMm, y: b2.yMm }),
      ).toBeCloseTo(10, 2);
    } finally {
      solver.dispose();
    }
  });

  it('Reference kind only displays measured distance and does not drive geometry', async () => {
    const solver = await initPlanegcsSolver({ useDefaultLocateFile: true });
    try {
      const { store, manager } = setupReferenceHarness(solver);
      manager.activate(DIMENSION_TOOL_ID);
      manager.handleInput(tap(20, 20, 1));
      manager.handleInput(tap(0, 20, 2));
      manager.setParam('value', 8);
      manager.setParam('dimType', 'reference');

      expect(manager.getSnapshot().paramValues.value?.value).toBeCloseTo(20, 2);
      expect(manager.apply()).toBe(true);

      const sk = getSketchNode(store.getDocument(), 'sk-ref');
      const dim = Object.values(sk?.dimensions ?? {})[0];
      expect(sk).toBeDefined();
      expect(dim).toMatchObject({ kind: 'distance', locked: false, reference: true, value: 20 });
      if (!sk || !dim) throw new Error('expected sketch and dim');
      expect(sk.entities.up0).toMatchObject({ xMm: 20 });
      expect(sk.entities.up1).toMatchObject({ xMm: 20 });

      // Adding a Reference dim does not prevent a subsequent driving dim or solve against fixed-copy refs.
      const fixedCopyRes = solver.solve({
        ...sk,
        dimensions: {
          ...sk.dimensions,
          dDrv: {
            id: 'dDrv',
            kind: 'distance',
            entityIds: ['ul1', 'rlRight'],
            value: 12,
            locked: true,
            reference: false,
            labelOffsetMm: { x: 0, y: 0 },
          },
        },
      });
      expect(fixedCopyRes.ok).toBe(true);
      expect(fixedCopyRes.positions.up0?.x).toBeCloseTo(48, 2);
      expect(fixedCopyRes.positions.rp1).toEqual({ x: 60, y: 0 });
      const refDist = measureDimensionValue(sk, dim, fixedCopyRes.positions);
      expect(refDist).toBeCloseTo(48, 2);
    } finally {
      solver.dispose();
    }
  });

  it('keeps holding dimension against fixed-copy references when host face is missing', async () => {
    const solver = await initPlanegcsSolver({ useDefaultLocateFile: true });
    try {
      const { store } = setupReferenceHarness(solver);
      store.dispatchBatch('Add driving offset dimension', [
        addSketchDimensionCommand('sk-ref', {
          id: 'd-fixed',
          kind: 'distance',
          entityIds: ['ul1', 'rlLeft'],
          value: 8,
          locked: true,
          reference: false,
          labelOffsetMm: { x: 4, y: 20 },
        }),
      ]);
      const sk = getSketchNode(store.getDocument(), 'sk-ref');
      expect(sk).toBeDefined();
      if (!sk) throw new Error('expected sketch');
      const solved = solver.solve(sk);
      expect(solved.ok).toBe(true);
      expect(solved.positions.rp0).toEqual({ x: 0, y: 0 });
      expect(solved.positions.rp3).toEqual({ x: 0, y: 40 });
      expect(solved.positions.up0?.x).toBeCloseTo(8, 2);
      expect(solved.positions.up1?.x).toBeCloseTo(8, 2);
    } finally {
      solver.dispose();
    }
  });

  it('supports point-to-circle rim distance (inside & outside, both pick orders, locked ref diameter, edit value)', async () => {
    const solver = await initPlanegcsSolver({ useDefaultLocateFile: true });
    try {
      const h = setupReferenceHarness(solver);
      // Add Ø30 mm reference disc centered at (30, 20) plus an interior hole center at (37, 20)
      h.store.dispatchBatch('Add reference circle + hole center', [
        addSketchEntityCommand('sk-ref', {
          id: 'rc-center',
          kind: 'point',
          xMm: 30,
          yMm: 20,
          construction: false,
          reference: true,
        }),
        addSketchEntityCommand('sk-ref', {
          id: 'rc-disc',
          kind: 'circle',
          centerPointId: 'rc-center',
          diameterMm: 30,
          construction: false,
          reference: true,
        }),
        addSketchEntityCommand('sk-ref', {
          id: 'hole-pt',
          kind: 'point',
          xMm: 37,
          yMm: 20,
          construction: false,
        }),
      ]);

      // Pick center of ref circle: label says Ref · center
      h.manager.activate(DIMENSION_TOOL_ID);
      h.manager.handleInput(tap(30, 20, 1));
      expect(h.manager.getSnapshot().paramValues.toPick?.value).toBe('🔒 Ref · center');

      // Reset picks, then pick hole-pt -> ref circle rim (circle selected at (45, 20))
      h.manager.cancel();
      h.manager.activate(DIMENSION_TOOL_ID);
      h.manager.handleInput(tap(37, 20, 2));
      h.manager.handleInput(tap(45, 20, 3));
      expect(h.manager.getSnapshot().paramValues.value?.value).toBeCloseTo(8, 2);
      expect(h.manager.getSnapshot().paramValues.toPick?.value).toBe('🔒 Ref · Circle 1');
      h.manager.setParam('value', 6);
      expect(h.manager.apply()).toBe(true);

      const skAfter = getSketchNode(h.store.getDocument(), 'sk-ref');
      const dim = Object.values(skAfter?.dimensions ?? {})[0];
      expect(dim).toMatchObject({
        kind: 'distance',
        entityIds: ['hole-pt', 'rc-disc'],
        value: 6,
        locked: true,
      });
      const solvedPt = skAfter?.entities['hole-pt'];
      expect(solvedPt).toMatchObject({ kind: 'point', xMm: 39, yMm: 20 });
      expect(skAfter?.entities['rc-disc']).toMatchObject({ diameterMm: 30 });
      expect(skAfter?.entities['rc-center']).toMatchObject({ xMm: 30, yMm: 20 });

      // Reverse pick order: ref circle first, outside point second at (50, 20) -> measures 5 mm, drives to 9 mm -> (54, 20)
      h.store.dispatchBatch('Add exterior point', [
        addSketchEntityCommand('sk-ref', {
          id: 'out-pt',
          kind: 'point',
          xMm: 50,
          yMm: 20,
          construction: false,
        }),
      ]);
      h.manager.activate(DIMENSION_TOOL_ID);
      h.manager.handleInput(tap(45, 20, 4));
      h.manager.handleInput(tap(50, 20, 5));
      expect(h.manager.getSnapshot().paramValues.value?.value).toBeCloseTo(5, 2);
      h.manager.setParam('value', 9);
      expect(h.manager.apply()).toBe(true);
      const skOut = getSketchNode(h.store.getDocument(), 'sk-ref');
      expect(skOut?.entities['out-pt']).toMatchObject({ kind: 'point', xMm: 54, yMm: 20 });

      // Cannot dimension a circle to its own center point
      h.manager.cancel();
      h.manager.activate(DIMENSION_TOOL_ID);
      h.manager.handleInput(tap(45, 20, 6));
      h.manager.handleInput(tap(30, 20, 7));
      expect(h.manager.getSnapshot().paramValues.mode?.value).toBe('none');
    } finally {
      solver.dispose();
    }
  });
});
