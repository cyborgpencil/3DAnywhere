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
import { createFakeKernel } from '@3da/kernel';
import {
  createFakeSolver,
  createToolSolverFacade,
  initPlanegcsSolver,
  pickSketchEntity,
  toSolveFn,
  type SketchSolver,
} from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import {
  buildEditDimensionCommitCommands,
  buildToggleDimensionLockAction,
} from '../over-constraint/editDimension';
import { DIMENSION_TOOL_ID, createDimensionTool } from './tool';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

function tap(x: number, y: number, timestampMs = 1) {
  return { kind: 'tap' as const, position: { x, y }, modifiers: NO_MODS, timestampMs };
}

function setupDimensionHarness(solver: SketchSolver) {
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

  // Seed a 60x40 constrained rectangle (p0 fixed, W=60 locked, H=40 locked) + circle + arc + standalone node
  store.dispatchBatch('Seed geometry', [
    addSketchEntityCommand('sketch-1', {
      id: 'p0',
      kind: 'point',
      xMm: 0,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'p1',
      kind: 'point',
      xMm: 60,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'p2',
      kind: 'point',
      xMm: 60,
      yMm: 40,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'p3',
      kind: 'point',
      xMm: 0,
      yMm: 40,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'l0',
      kind: 'line',
      startPointId: 'p0',
      endPointId: 'p1',
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'l1',
      kind: 'line',
      startPointId: 'p1',
      endPointId: 'p2',
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'l2',
      kind: 'line',
      startPointId: 'p2',
      endPointId: 'p3',
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'l3',
      kind: 'line',
      startPointId: 'p3',
      endPointId: 'p0',
      construction: false,
    }),
    addSketchConstraintCommand('sketch-1', { id: 'ch0', kind: 'horizontal', entityIds: ['l0'] }),
    addSketchConstraintCommand('sketch-1', { id: 'cv1', kind: 'vertical', entityIds: ['l1'] }),
    addSketchConstraintCommand('sketch-1', { id: 'ch2', kind: 'horizontal', entityIds: ['l2'] }),
    addSketchConstraintCommand('sketch-1', { id: 'cv3', kind: 'vertical', entityIds: ['l3'] }),
    addSketchConstraintCommand('sketch-1', { id: 'cf0', kind: 'fix', entityIds: ['p0'] }),
    addSketchDimensionCommand('sketch-1', {
      id: 'dw',
      kind: 'length',
      entityIds: ['l0'],
      value: 60,
      locked: true,
      reference: false,
      labelOffsetMm: { x: 30, y: -8 },
    }),
    addSketchDimensionCommand('sketch-1', {
      id: 'dh',
      kind: 'length',
      entityIds: ['l1'],
      value: 40,
      locked: true,
      reference: false,
      labelOffsetMm: { x: 68, y: 20 },
    }),
    // Circle at (20, 80) diameter 30
    addSketchEntityCommand('sketch-1', {
      id: 'cPt',
      kind: 'point',
      xMm: 20,
      yMm: 80,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'cir1',
      kind: 'circle',
      centerPointId: 'cPt',
      diameterMm: 30,
      construction: false,
    }),
    // Arc from (80, 60) to (120, 60) through (100, 75)
    addSketchEntityCommand('sketch-1', {
      id: 'as',
      kind: 'point',
      xMm: 80,
      yMm: 60,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'ae',
      kind: 'point',
      xMm: 120,
      yMm: 60,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'am',
      kind: 'point',
      xMm: 100,
      yMm: 75,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'arc1',
      kind: 'arc',
      startPointId: 'as',
      endPointId: 'ae',
      midPointId: 'am',
      construction: false,
    }),
  ]);

  const kernel = createFakeKernel();
  const manager = createToolManager({
    store,
    registry: createToolRegistry([createDimensionTool()]),
    nextId,
    projectToSketch: (pt) => ({ x: pt.x, y: pt.y }),
    pick: (pt) => pickSketchEntity(getSketchNode(store.getDocument(), 'sketch-1') ?? null, pt, 4),
    solver: createToolSolverFacade(solver, () => store.getDocument()),
  });
  return { store, manager, kernel };
}

describe('dimensions.dimension state machine', () => {
  it('picks circle (diameter only), arc (radius+angle / radius / angle), and two-pick node+line distance with FakeSolver', async () => {
    const { store, manager, kernel } = setupDimensionHarness(createFakeSolver());
    manager.activate(DIMENSION_TOOL_ID);
    expect(manager.getSnapshot().canLeave).toBe('ok');

    // Pick circle rim at (35, 80) -> diameter 30
    manager.handleInput(tap(35, 80, 1));
    expect(manager.getSnapshot().canLeave).toBe('needs-apply-or-discard');
    expect(manager.getSnapshot().paramValues.value?.value).toBe(30);
    expect(manager.getSnapshot().preview?.dimensions?.[0]?.dimKind).toBe('diameter');
    expect(manager.apply()).toBe(true);
    expect(manager.getActiveTool()?.id).toBe(DIMENSION_TOOL_ID);

    // Pick arc at (100, 75) -> Show: Radius + angle creates both radius and angle dims
    manager.handleInput(tap(95, 74, 2));
    expect(manager.getSnapshot().paramValues.mode?.value).toBe('arc');
    expect(manager.getSnapshot().preview?.dimensions).toHaveLength(2);
    manager.setParam('arcShow', 'radius');
    expect(manager.getSnapshot().preview?.dimensions).toHaveLength(1);
    manager.setParam('arcShow', 'both');
    expect(manager.apply()).toBe(true);

    // Two picks: Node cPt (20, 80) + Line l1 (60, 20) -> node-to-line distance = 40
    manager.handleInput(tap(20, 80, 3));
    manager.handleInput(tap(60, 20, 4));
    expect(manager.getSnapshot().paramValues.value?.value).toBe(40);
    expect(manager.getSnapshot().preview?.dimensions?.[0]?.dimKind).toBe('distance');
    expect(manager.apply()).toBe(true);

    const sketch = getSketchNode(store.getDocument(), 'sketch-1');
    const dims = Object.values(sketch?.dimensions ?? {});
    // 2 seeded + 1 circle + 2 arc + 1 node-to-line = 6
    expect(dims).toHaveLength(6);

    const rebuilt = await kernel.rebuild({ features: [], profiles: {} });
    expect(rebuilt.status).toBe('ok');
    kernel.dispose();
  });

  it('runs full over-constraint flow (Apply blocked, resolve, Apply) and Edit later with real planegcs', async () => {
    const solver = await initPlanegcsSolver({ useDefaultLocateFile: true });
    try {
      const { store, manager } = setupDimensionHarness(solver);
      manager.activate(DIMENSION_TOOL_ID);

      // Pick top edge l2 (30, 40) on constrained 60x40 rectangle -> over-constrained with dw (60.00)
      manager.handleInput(tap(30, 40, 1));
      const oc = manager.getSnapshot().preview?.overConstraint;
      expect(oc).toBeDefined();
      expect(oc?.conflictDimensionId).toBe('dw');
      expect(oc?.message).toContain('60.00');
      expect(manager.getSnapshot().preview?.dimensions?.[0]?.style).toBe('conflict');

      // ✓ Apply is blocked while the size conflicts: nothing is added and the pick stays.
      const before = getSketchNode(store.getDocument(), 'sketch-1');
      expect(manager.apply()).toBe(false);
      const afterBlocked = getSketchNode(store.getDocument(), 'sketch-1');
      expect(Object.keys(afterBlocked?.dimensions ?? {})).toEqual(
        Object.keys(before?.dimensions ?? {}),
      );
      expect(manager.getSnapshot().preview?.overConstraint).toBeDefined();

      // Resolve the conflict (unlock 60.00), then ✓ Apply adds the new driving size.
      const unlock = buildToggleDimensionLockAction(
        afterBlocked ?? null,
        'dw',
        toSolveFn(solver),
        store.getDocument().units,
      );
      expect(unlock.kind).toBe('commit');
      if (unlock.kind === 'commit') store.dispatchBatch(unlock.label, unlock.commands);
      expect(manager.apply()).toBe(true);

      const afterSwap = getSketchNode(store.getDocument(), 'sketch-1');
      if (!afterSwap) throw new Error('Missing sketch');
      expect(afterSwap.dimensions.dw?.locked).toBe(false);
      const newDriving = Object.values(afterSwap.dimensions).find(
        (d) => d.id !== 'dw' && d.id !== 'dh' && d.locked,
      );
      expect(newDriving?.entityIds).toEqual(['l2']);
      expect(solver.solve(afterSwap).ok).toBe(true);
      // Rect=0 + Circle=3 + Arc=5 -> 8 DOF total
      expect(solver.solve(afterSwap).dof).toBe(8);

      // One-tap unlock toggle (dim-02) on dh
      const toggleOff = buildToggleDimensionLockAction(
        afterSwap,
        'dh',
        toSolveFn(solver),
        store.getDocument().units,
      );
      expect(toggleOff.kind).toBe('commit');
      if (toggleOff.kind === 'commit') {
        store.dispatchBatch(toggleOff.label, toggleOff.commands);
      }
      expect(getSketchNode(store.getDocument(), 'sketch-1')?.dimensions.dh?.locked).toBe(false);

      // Re-lock dh
      const skUnlocked = getSketchNode(store.getDocument(), 'sketch-1') ?? null;
      const toggleOn = buildToggleDimensionLockAction(
        skUnlocked,
        'dh',
        toSolveFn(solver),
        store.getDocument().units,
      );
      expect(toggleOn.kind).toBe('commit');
      if (toggleOn.kind === 'commit') {
        store.dispatchBatch(toggleOn.label, toggleOn.commands);
      }

      // Edit later (dim-11): edit newDriving width from 60 -> 80 and verify geometry moves
      const skBeforeEdit = getSketchNode(store.getDocument(), 'sketch-1') ?? null;
      if (!newDriving) throw new Error('Missing driving dim');
      const editOutcome = buildEditDimensionCommitCommands({
        sketch: skBeforeEdit,
        dimensionId: newDriving.id,
        nextValue: 80,
        nextType: 'driving',
        solve: toSolveFn(solver),
        units: store.getDocument().units,
      });
      expect(editOutcome.ok).toBe(true);
      if (editOutcome.ok) {
        store.dispatchBatch(editOutcome.label, editOutcome.commands);
      }
      const skAfterEdit = getSketchNode(store.getDocument(), 'sketch-1');
      const p1 = skAfterEdit?.entities.p1;
      const p2 = skAfterEdit?.entities.p2;
      expect(p1?.kind === 'point' ? p1.xMm : 0).toBeCloseTo(80, 2);
      expect(p2?.kind === 'point' ? p2.xMm : 0).toBeCloseTo(80, 2);
      // Unlocked bottom edge dim synced automatically to 80
      expect(skAfterEdit?.dimensions.dw?.value).toBeCloseTo(80, 2);
      // Edit later changes only the edited dimension's lock: no other dimension is unlocked
      // (the old swap-on-commit path is gone).
      for (const [id, before] of Object.entries(skBeforeEdit?.dimensions ?? {})) {
        if (id === newDriving.id) continue;
        expect(skAfterEdit?.dimensions[id]?.locked).toBe(before.locked);
      }
    } finally {
      solver.dispose();
    }
  });
});
