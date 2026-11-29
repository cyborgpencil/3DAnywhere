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
import { createFakeKernel } from '@3da/kernel';
import {
  createFakeSolver,
  createToolSolverFacade,
  initPlanegcsSolver,
  pickSketchEntity,
  type SketchSolver,
} from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import { CONSTRAIN_TOOL_ID, createConstrainTool } from './tool';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

function tap(x: number, y: number, timestampMs = 1) {
  return { kind: 'tap' as const, position: { x, y }, modifiers: NO_MODS, timestampMs };
}

function setupConstrainHarness(solver: SketchSolver) {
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
  store.dispatchBatch('Init', [
    addNodeCommand(sketch),
    setActiveSketchCommand('sketch-1'),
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
      xMm: 40,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'p3',
      kind: 'point',
      xMm: 0,
      yMm: 20,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'p4',
      kind: 'point',
      xMm: 40,
      yMm: 28,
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
      startPointId: 'p3',
      endPointId: 'p4',
      construction: false,
    }),
    addSketchConstraintCommand('sketch-1', { id: 'f1', kind: 'fix', entityIds: ['p1'] }),
    addSketchConstraintCommand('sketch-1', { id: 'f2', kind: 'fix', entityIds: ['p2'] }),
    addSketchConstraintCommand('sketch-1', { id: 'f3', kind: 'fix', entityIds: ['p3'] }),
  ]);

  const kernel = createFakeKernel();
  const manager = createToolManager({
    store,
    registry: createToolRegistry([createConstrainTool()]),
    nextId,
    projectToSketch: (pt) => ({ x: pt.x, y: pt.y }),
    pick: (pt) => pickSketchEntity(getSketchNode(store.getDocument(), 'sketch-1') ?? null, pt, 4),
    solver: createToolSolverFacade(solver, () => store.getDocument()),
  });
  return { store, manager, kernel };
}

describe('3d-view.constrain state machine', () => {
  it('picks two lines, greys inapplicable types, blocks over-constraint, and stays active after Apply', async () => {
    const { store, manager, kernel } = setupConstrainHarness(createFakeSolver());
    manager.activate(CONSTRAIN_TOOL_ID);
    expect(manager.getSnapshot().canLeave).toBe('ok');

    manager.handleInput(tap(20, 0, 1));
    manager.handleInput(tap(20, 24, 2));
    expect(manager.getSnapshot().canLeave).toBe('needs-apply-or-discard');
    const applicable = String(manager.getSnapshot().paramValues.applicableKinds?.value ?? '').split(
      ',',
    );
    expect(applicable).toContain('parallel');
    expect(applicable).toContain('perpendicular');
    expect(applicable).not.toContain('coincident');
    expect(applicable).not.toContain('tangent');
    expect(applicable).not.toContain('midpoint');

    // Selecting an inapplicable type is ignored
    manager.setParam('constraintKind', 'tangent');
    expect(manager.getSnapshot().paramValues.constraintKind?.value).toBe('');

    // Selecting Parallel works and commits on Apply
    manager.setParam('constraintKind', 'parallel');
    expect(manager.apply()).toBe(true);
    expect(manager.getActiveTool()?.id).toBe(CONSTRAIN_TOOL_ID);
    expect(manager.getSnapshot().canLeave).toBe('ok');

    const sketch = getSketchNode(store.getDocument(), 'sketch-1');
    const parallels = Object.values(sketch?.constraints ?? {}).filter((c) => c.kind === 'parallel');
    expect(parallels).toHaveLength(1);

    // Cancel clears pending picks
    manager.handleInput(tap(20, 0, 3));
    expect(manager.getSnapshot().canLeave).toBe('needs-apply-or-discard');
    manager.cancel();
    expect(manager.getSnapshot().canLeave).toBe('ok');

    const rebuilt = await kernel.rebuild({ features: [], profiles: {} });
    expect(rebuilt.status).toBe('ok');
    kernel.dispose();
  });

  it('solves geometry on Apply (Parallel makes second line horizontal) and refuses conflicting constraint with real planegcs', async () => {
    const solver = await initPlanegcsSolver({ useDefaultLocateFile: true });
    try {
      const { store, manager } = setupConstrainHarness(solver);
      manager.activate(CONSTRAIN_TOOL_ID);

      // Apply Parallel between l1 (horizontal) and l2 (tilted to y=28)
      manager.handleInput(tap(20, 0, 1));
      manager.handleInput(tap(20, 24, 2));
      manager.setParam('constraintKind', 'parallel');
      expect(manager.apply()).toBe(true);

      const afterParallel = getSketchNode(store.getDocument(), 'sketch-1');
      const p4 = afterParallel?.entities.p4;
      expect(p4?.kind === 'point' ? p4.yMm : -1).toBeCloseTo(20, 2);

      // Trying to make l1 Vertical conflicts with fixed horizontal endpoints p1=(0,0) & p2=(40,0) -> refused!
      manager.handleInput(tap(20, 0, 3));
      manager.setParam('constraintKind', 'vertical');
      expect(manager.getSnapshot().preview?.overConstraint).toBeDefined();
      expect(manager.apply()).toBe(false);
    } finally {
      solver.dispose();
    }
  });
});
