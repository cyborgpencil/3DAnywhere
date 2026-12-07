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
import { MIRROR_TOOL_ID, createMirrorTool } from './tool';

const NO_MODS: InputModifiers = { shift: false, ctrl: false, alt: false, meta: false };

function setupMirrorHarness(preselectedIds: readonly string[] = []) {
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
    registry: createToolRegistry([createMirrorTool()]),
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
    getSelectedSketchEntityIds: () => preselectedIds,
  });

  return { store, manager, solver };
}

function seedGeometry(store: ReturnType<typeof setupMirrorHarness>['store']): void {
  store.dispatchBatch('Seed lines', [
    addSketchEntityCommand('sketch-1', {
      id: 'p1',
      kind: 'point',
      xMm: 10,
      yMm: 5,
      construction: false,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'p2',
      kind: 'point',
      xMm: 25,
      yMm: 15,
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
      id: 'ax1',
      kind: 'point',
      xMm: 0,
      yMm: -30,
      construction: true,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'ax2',
      kind: 'point',
      xMm: 0,
      yMm: 30,
      construction: true,
    }),
    addSketchEntityCommand('sketch-1', {
      id: 'axisLine',
      kind: 'line',
      startPointId: 'ax1',
      endPointId: 'ax2',
      construction: true,
    }),
    addSketchConstraintCommand('sketch-1', { id: 'cFixAx1', kind: 'fix', entityIds: ['ax1'] }),
    addSketchConstraintCommand('sketch-1', { id: 'cFixAx2', kind: 'fix', entityIds: ['ax2'] }),
  ]);
}

describe('sketch.mirror tool', () => {
  it('picks shape and mirror line interactively, previews dashed copy, commits in one undo step, and stays active', () => {
    const { store, manager } = setupMirrorHarness();
    seedGeometry(store);

    expect(manager.activate(MIRROR_TOOL_ID)).toEqual({
      status: 'activated',
      toolId: MIRROR_TOOL_ID,
    });
    expect(manager.getSnapshot().paramValues.pickStep?.value).toBe('shapes');
    expect(manager.getSnapshot().paramValues.ready?.value).toBe('false');

    // Pick line l1 (midpoint is ~(17.5, 10))
    manager.handleInput({
      kind: 'tap',
      position: { x: 17.5, y: 10 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    expect(manager.getSnapshot().paramValues.selectedSummary?.value).toBe('1 line');
    expect(manager.getSnapshot().canLeave).toBe('needs-apply-or-discard');

    // Switch pick step to Mirror line and pick axisLine at (0, 0)
    manager.setParam('pickStep', 'axis');
    manager.handleInput({
      kind: 'tap',
      position: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 2,
    });
    expect(manager.getSnapshot().paramValues.mirrorLineLabel?.value).toBe('Line 2');
    expect(manager.getSnapshot().paramValues.ready?.value).toBe('true');

    const pv = manager.getSnapshot().preview;
    expect(pv?.segments.length).toBeGreaterThanOrEqual(2);
    expect(pv?.highlightedEntityIds).toContain('l1');
    expect(pv?.highlightedEntityIds).toContain('axisLine');

    expect(manager.apply()).toBe(true);
    // Tool stays active with fresh session
    expect(manager.getSnapshot().activeToolId).toBe(MIRROR_TOOL_ID);
    expect(manager.getSnapshot().paramValues.ready?.value).toBe('false');

    const sk = getSketchNode(store.getDocument(), 'sketch-1');
    const lines = Object.values(sk?.entities ?? {}).filter((e) => e.kind === 'line');
    expect(lines).toHaveLength(3);
    const symConstraints = Object.values(sk?.constraints ?? {}).filter(
      (c) => c.kind === 'symmetric',
    );
    expect(symConstraints).toHaveLength(2);

    // One undo removes the whole mirror
    expect(manager.stepBack()).toBe('document');
    const afterUndo = getSketchNode(store.getDocument(), 'sketch-1');
    expect(Object.values(afterUndo?.entities ?? {}).filter((e) => e.kind === 'line')).toHaveLength(
      2,
    );
    expect(
      Object.values(afterUndo?.constraints ?? {}).filter((c) => c.kind === 'symmetric'),
    ).toHaveLength(0);
  });

  it('carries pre-selected non-reference sketch entities into Mirror and supports Keep original: No', () => {
    const { store, manager } = setupMirrorHarness(['l1']);
    seedGeometry(store);

    manager.activate(MIRROR_TOOL_ID);
    expect(manager.getSnapshot().paramValues.pickStep?.value).toBe('axis');
    expect(manager.getSnapshot().paramValues.selectedSummary?.value).toBe('1 line');

    manager.setParam('axisKind', 'y');
    manager.setParam('keepOriginal', 'no');
    manager.setParam('kind', 'construction');
    expect(manager.getSnapshot().paramValues.mirrorLineLabel?.value).toBe('Y axis');
    expect(manager.getSnapshot().paramValues.ready?.value).toBe('true');

    expect(manager.apply()).toBe(true);
    const sk = getSketchNode(store.getDocument(), 'sketch-1');
    expect(sk?.entities.l1).toBeUndefined();
    expect(sk?.entities.p1).toBeUndefined();
    const lines = Object.values(sk?.entities ?? {}).filter((e) => e.kind === 'line');
    expect(lines).toHaveLength(2);
    const copiedLine = lines.find((l) => l.id !== 'axisLine');
    expect(copiedLine?.construction).toBe(true);
    if (copiedLine?.kind === 'line') {
      const sp = sk?.entities[copiedLine.startPointId];
      const ep = sk?.entities[copiedLine.endPointId];
      expect(sp?.kind === 'point' && sp.xMm).toBe(-10);
      expect(ep?.kind === 'point' && ep.xMm).toBe(-25);
    }
  });

  it('ignores reference entities when toggled or pre-selected', () => {
    const { store, manager } = setupMirrorHarness(['refLine']);
    seedGeometry(store);
    store.dispatchBatch('Add reference line', [
      addSketchEntityCommand('sketch-1', {
        id: 'rp1',
        kind: 'point',
        xMm: 2,
        yMm: 0,
        construction: true,
        reference: true,
      }),
      addSketchEntityCommand('sketch-1', {
        id: 'rp2',
        kind: 'point',
        xMm: 2,
        yMm: 10,
        construction: true,
        reference: true,
      }),
      addSketchEntityCommand('sketch-1', {
        id: 'refLine',
        kind: 'line',
        startPointId: 'rp1',
        endPointId: 'rp2',
        construction: true,
        reference: true,
      }),
    ]);

    manager.activate(MIRROR_TOOL_ID);
    expect(manager.getSnapshot().paramValues.selectedSummary?.value).toBe('—');
    manager.handleInput({
      kind: 'tap',
      position: { x: 2, y: 5 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    expect(manager.getSnapshot().paramValues.selectedSummary?.value).toBe('—');
  });

  it('creates real planegcs symmetric constraints so moving an original point moves its mirror copy', async () => {
    const { store, manager } = setupMirrorHarness(['l1']);
    seedGeometry(store);
    manager.activate(MIRROR_TOOL_ID);
    manager.handleInput({
      kind: 'tap',
      position: { x: 0, y: 0 },
      modifiers: NO_MODS,
      timestampMs: 1,
    });
    expect(manager.apply()).toBe(true);

    const committedSketch = getSketchNode(store.getDocument(), 'sketch-1');
    expect(committedSketch).toBeDefined();
    if (!committedSketch) return;

    const realSolver = await initPlanegcsSolver();
    try {
      // Drag p1 from (10, 5) to (22, 8); mirrored point copy should solve to (-22, 8).
      const solved = realSolver.solve({
        entities: committedSketch.entities,
        constraints: committedSketch.constraints,
        dimensions: committedSketch.dimensions,
        dragTarget: { pointId: 'p1', targetMm: { x: 22, y: 8 } },
      });
      expect(solved.ok).toBe(true);
      const updated = applySolveResultToSketch(committedSketch, solved);
      const sym = Object.values(updated.constraints).find(
        (c) => c.kind === 'symmetric' && c.entityIds[0] === 'p1',
      );
      expect(sym).toBeDefined();
      const copyPtId = sym?.entityIds[1] ?? '';
      const copyPt = updated.entities[copyPtId];
      expect(copyPt?.kind).toBe('point');
      if (copyPt?.kind === 'point') {
        expect(copyPt.xMm).toBeCloseTo(-22, 3);
        expect(copyPt.yMm).toBeCloseTo(8, 3);
      }
    } finally {
      realSolver.dispose();
    }
  });
});
