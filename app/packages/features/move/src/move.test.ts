import {
  addFeatureCommand,
  addNodeCommand,
  addSketchConstraintCommand,
  addSketchDimensionCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  getComponentNode,
  setNodeLockedCommand,
  type DocumentStore,
  type IdGenerator,
  type NodeId,
  type PlaneNode,
  type ProjectDocument,
  type SketchNode,
} from '@3da/core';
import { createFakeKernel, type KernelProfile2D } from '@3da/kernel';
import { initPlanegcsSolver, type PlanegcsSketchSolver } from '@3da/sketch';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { rebuildSignature } from '../../../app/src/model/rebuildSignature';
import {
  EMPTY_MOVE_SELECTION,
  applyMoveDelta,
  applyMoveEdit,
  describeMoveSelection,
  planEntityMove,
  planPlaneMove,
  planSketchMove,
  planSolidMove,
  previewMove,
  type MoveEnv,
  type MoveSelection,
} from './index';

function seqIds(prefix: string): IdGenerator {
  let n = 0;
  return () => {
    n += 1;
    return `${prefix}-${String(n)}`;
  };
}

type Seed = { readonly store: DocumentStore; readonly env: MoveEnv; readonly xyId: NodeId };

let solver: PlanegcsSketchSolver;

beforeAll(async () => {
  solver = await initPlanegcsSolver({ useDefaultLocateFile: true });
});

afterAll(() => {
  solver.dispose();
});

function seed(): Seed {
  const store = createDocumentStore(createDocument({ name: 'Part', idGenerator: seqIds('d') }));
  const xyId = findBasePlaneId(store.getDocument(), 'XY');
  if (!xyId) throw new Error('missing XY plane');
  return { store, env: { store, solver, nextId: seqIds('m') }, xyId };
}

function addRect(store: DocumentStore, sketchId: NodeId, planeId: NodeId, name = 'Sketch'): void {
  store.dispatch(createSketchCommand({ id: sketchId, planeId, name }));
  const pts: Array<[string, number, number]> = [
    ['p0', 0, 0],
    ['p1', 30, 0],
    ['p2', 30, 20],
    ['p3', 0, 20],
  ];
  for (const [id, x, y] of pts) {
    store.dispatch(
      addSketchEntityCommand(sketchId, { id, kind: 'point', xMm: x, yMm: y, construction: false }),
    );
  }
  const lines: Array<[string, string, string]> = [
    ['l0', 'p0', 'p1'],
    ['l1', 'p1', 'p2'],
    ['l2', 'p2', 'p3'],
    ['l3', 'p3', 'p0'],
  ];
  for (const [id, a, b] of lines) {
    store.dispatch(
      addSketchEntityCommand(sketchId, {
        id,
        kind: 'line',
        startPointId: a,
        endPointId: b,
        construction: false,
      }),
    );
  }
}

function addExtrude(store: DocumentStore, sketchId: NodeId, featureId: NodeId): void {
  const doc = store.getDocument();
  store.dispatchBatch('Extrude', [
    addFeatureCommand(doc.activeComponentId, {
      id: featureId,
      name: 'Extrude 1',
      suppressed: false,
      kind: 'extrude',
      sketchId,
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
    }),
    addNodeCommand({
      id: `body-${featureId}`,
      kind: 'body',
      name: 'Extrude 1',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      sourceFeatureId: featureId,
    }),
  ]);
}

function sketchOf(doc: ProjectDocument, id: NodeId): SketchNode {
  const node = doc.nodes[id];
  if (node?.kind !== 'sketch') throw new Error(`no sketch ${id}`);
  return node;
}

function planeOf(doc: ProjectDocument, id: NodeId): PlaneNode {
  const node = doc.nodes[id];
  if (node?.kind !== 'plane') throw new Error(`no plane ${id}`);
  return node;
}

function moveRows(doc: ProjectDocument) {
  const comp = doc.nodes[doc.activeComponentId];
  return comp?.kind === 'component' ? comp.features.filter((f) => f.kind === 'move') : [];
}

function pointOf(doc: ProjectDocument, sketchId: NodeId, id: NodeId) {
  const entity = sketchOf(doc, sketchId).entities[id];
  if (entity?.kind !== 'point') throw new Error(`no point ${id}`);
  return { x: entity.xMm, y: entity.yMm };
}

const sel = (partial: Partial<MoveSelection>): MoveSelection => ({
  ...EMPTY_MOVE_SELECTION,
  ...partial,
});

describe('move adapters per object type', () => {
  it('solid adapter records the target feature ids and refuses missing or locked solids', () => {
    const { store, xyId } = seed();
    addRect(store, 'sk', xyId, 'Sketch 1');
    addExtrude(store, 'sk', 'ex-1');
    const ok = planSolidMove(store.getDocument(), ['ex-1'], { x: 20, y: 0, z: 0 });
    expect(ok.ok && ok.step.targetKind).toBe('solid');
    expect(ok.ok && ok.step.description).toBe('Extrude 1');
    expect(ok.ok && ok.step.commands.length).toBe(0);
    const missing = planSolidMove(store.getDocument(), ['nope'], { x: 1, y: 0, z: 0 });
    expect(!missing.ok && missing.reason).toBe('missing');
    store.dispatch(setNodeLockedCommand('body-ex-1', true));
    const locked = planSolidMove(store.getDocument(), ['ex-1'], { x: 1, y: 0, z: 0 });
    expect(!locked.ok && locked.reason).toBe('locked');
  });

  it('sketch adapter gives a sketch on a base plane its own plane and moves that plane after', () => {
    const { store, env, xyId } = seed();
    addRect(store, 'sk-a', xyId, 'Sketch A');
    addRect(store, 'sk-b', xyId, 'Sketch B');
    const result = applyMoveDelta(sel({ sketches: ['sk-a'] }), { x: 5, y: 0, z: 12 }, env);
    expect(result.ok).toBe(true);
    const doc = store.getDocument();
    const own = planeOf(doc, sketchOf(doc, 'sk-a').planeId);
    expect(own.id).not.toBe(xyId);
    expect(own.originMm).toEqual({ x: 5, y: 0, z: 12 });
    expect(own.source).toEqual({ kind: 'offset', referencePlaneId: xyId, offsetMm: 12 });
    expect(sketchOf(doc, 'sk-b').planeId).toBe(xyId);
    expect(planeOf(doc, xyId).originMm).toEqual({ x: 0, y: 0, z: 0 });
    // geometry is untouched: the plane carries it
    expect(pointOf(doc, 'sk-a', 'p1')).toEqual({ x: 30, y: 0 });
    // moving it again translates its own plane in place instead of adding another
    const nodeCount = Object.keys(doc.nodes).length;
    expect(applyMoveDelta(sel({ sketches: ['sk-a'] }), { x: 1, y: 2, z: 0 }, env).ok).toBe(true);
    const after = store.getDocument();
    expect(Object.keys(after.nodes).length).toBe(nodeCount);
    expect(planeOf(after, own.id).originMm).toEqual({ x: 6, y: 2, z: 12 });
    expect(planSketchMove(after, ['missing'], { x: 1, y: 0, z: 0 }, env.nextId).ok).toBe(false);
  });

  it('plane adapter translates a construction plane and refuses the locked base planes', () => {
    const { store, env, xyId } = seed();
    expect(planPlaneMove(store.getDocument(), [xyId], { x: 1, y: 0, z: 0 })).toMatchObject({
      ok: false,
      reason: 'locked',
    });
    store.dispatch(
      addNodeCommand({
        id: 'pl-1',
        kind: 'plane',
        name: 'Plane 1',
        parentId: store.getDocument().activeComponentId,
        visible: true,
        locked: false,
        originMm: { x: 0, y: 0, z: 5 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
        source: { kind: 'offset', referencePlaneId: xyId, offsetMm: 5 },
      }),
    );
    expect(applyMoveDelta(sel({ planes: ['pl-1'] }), { x: 0, y: 3, z: -2 }, env).ok).toBe(true);
    expect(planeOf(store.getDocument(), 'pl-1').originMm).toEqual({ x: 0, y: 3, z: 3 });
  });

  it('entity adapter translates a closed shape rigidly and solves ties to geometry that stays', () => {
    const { store, env, xyId } = seed();
    addRect(store, 'sk', xyId);
    store.dispatch(
      addSketchEntityCommand('sk', {
        id: 'q',
        kind: 'point',
        xMm: 60,
        yMm: 0,
        construction: false,
      }),
    );
    store.dispatch(
      addSketchEntityCommand('sk', {
        id: 'lq',
        kind: 'line',
        startPointId: 'p1',
        endPointId: 'q',
        construction: false,
      }),
    );
    store.dispatch(
      addSketchConstraintCommand('sk', { id: 'h', kind: 'horizontal', entityIds: ['lq'] }),
    );
    store.dispatch(
      addSketchDimensionCommand('sk', {
        id: 'len',
        kind: 'length',
        entityIds: ['l1'],
        value: 20,
        locked: true,
        reference: false,
        labelOffsetMm: { x: 0, y: 0 },
      }),
    );
    const moved = applyMoveDelta(
      sel({ entities: { sketchId: 'sk', entityIds: ['l0', 'l1', 'l2', 'l3'] } }),
      { x: 20, y: -5, z: 0 },
      env,
    );
    expect(moved.ok).toBe(true);
    const doc = store.getDocument();
    expect(pointOf(doc, 'sk', 'p0')).toEqual({ x: 20, y: -5 });
    expect(pointOf(doc, 'sk', 'p2')).toEqual({ x: 50, y: 15 });
    // the horizontal line to the point that stayed is solved: q follows p1 in Y
    expect(pointOf(doc, 'sk', 'q').y).toBeCloseTo(-5, 3);
    expect(pointOf(doc, 'sk', 'q').x).toBeCloseTo(60, 3);
  });

  it('entity adapter is blocked by a fix or a typed position and names the blocker', () => {
    const { store, env, xyId } = seed();
    addRect(store, 'sk', xyId);
    store.dispatch(addSketchConstraintCommand('sk', { id: 'fx', kind: 'fix', entityIds: ['p0'] }));
    const blocked = planEntityMove(store.getDocument(), 'sk', ['p0'], { x: 5, y: 0, z: 0 }, solver);
    expect(blocked).toMatchObject({ ok: false, reason: 'blocked', blockerIds: ['fx'] });
    const result = applyMoveDelta(
      sel({ entities: { sketchId: 'sk', entityIds: ['p0'] } }),
      { x: 5, y: 0, z: 0 },
      env,
    );
    expect(result.ok).toBe(false);
    expect(moveRows(store.getDocument()).length).toBe(0);
    expect(pointOf(store.getDocument(), 'sk', 'p0')).toEqual({ x: 0, y: 0 });
  });

  it('entity adapter is blocked by a locked size between a moved and a pinned point', () => {
    const { store, xyId } = seed();
    addRect(store, 'sk', xyId);
    store.dispatch(addSketchConstraintCommand('sk', { id: 'fx2', kind: 'fix', entityIds: ['p1'] }));
    store.dispatch(
      addSketchDimensionCommand('sk', {
        id: 'w',
        kind: 'length',
        entityIds: ['l0'],
        value: 30,
        locked: true,
        reference: false,
        labelOffsetMm: { x: 0, y: 0 },
      }),
    );
    const blocked = planEntityMove(store.getDocument(), 'sk', ['p0'], { x: 0, y: 8, z: 0 }, solver);
    // p0 may slide on the circle around the fixed p1, but a 8 mm straight lift breaks the 30 mm size
    expect(blocked.ok).toBe(false);
    expect(!blocked.ok && blocked.blockerIds.length).toBeGreaterThan(0);
  });
});

describe('applyMoveDelta as one undoable timeline command', () => {
  it('adds one Move row per moved kind in a single undo step and undo/redo restores both', () => {
    const { store, env, xyId } = seed();
    addRect(store, 'sk', xyId, 'Sketch 1');
    addExtrude(store, 'sk', 'ex-1');
    const before = store.getDocument();
    const depth = store.getHistorySnapshot().undoDepth;
    const result = applyMoveDelta(
      sel({ solids: ['ex-1'], sketches: ['sk'] }),
      { x: 10, y: 0, z: 0 },
      env,
    );
    expect(result).toMatchObject({ ok: true });
    expect(store.getHistorySnapshot().undoDepth).toBe(depth + 1);
    const rows = moveRows(store.getDocument());
    expect(rows.map((r) => r.name)).toEqual(['Move 1 · Extrude 1', 'Move 2 · Sketch 1']);
    expect(rows[0]).toMatchObject({
      targetKind: 'solid',
      targetIds: ['ex-1'],
      deltaMm: { x: 10, y: 0, z: 0 },
    });
    store.undo();
    expect(store.getDocument()).toEqual(before);
    store.redo();
    expect(moveRows(store.getDocument()).length).toBe(2);
  });

  it('refuses empty selections and zero distances without touching the document', () => {
    const { store, env } = seed();
    const doc = store.getDocument();
    expect(applyMoveDelta(EMPTY_MOVE_SELECTION, { x: 1, y: 0, z: 0 }, env)).toMatchObject({
      ok: false,
      reason: 'empty',
    });
    expect(applyMoveDelta(sel({ solids: ['x'] }), { x: 0, y: 0, z: 0 }, env)).toMatchObject({
      ok: false,
      reason: 'rejected',
    });
    expect(store.getDocument()).toBe(doc);
  });

  it('describes the selection for the hint pill', () => {
    const { store, xyId } = seed();
    addRect(store, 'sk', xyId, 'Sketch 2');
    addExtrude(store, 'sk', 'ex-1');
    const doc = store.getDocument();
    expect(describeMoveSelection(doc, sel({ sketches: ['sk'] }))).toBe('Sketch 2');
    expect(describeMoveSelection(doc, sel({ solids: ['ex-1'] }))).toBe('Extrude 1');
    expect(
      describeMoveSelection(doc, sel({ entities: { sketchId: 'sk', entityIds: ['l0', 'l1'] } })),
    ).toBe('2 entities');
    expect(describeMoveSelection(doc, sel({ solids: ['ex-1'], sketches: ['sk'] }))).toBe(
      '2 objects',
    );
  });

  it('refuses moving reference entities', () => {
    const { store, xyId } = seed();
    addRect(store, 'sk', xyId);
    store.dispatch(
      addSketchEntityCommand('sk', {
        id: 'rp',
        kind: 'point',
        xMm: 0,
        yMm: 0,
        construction: false,
        reference: true,
      }),
    );
    store.dispatch(
      addSketchEntityCommand('sk', {
        id: 'rl',
        kind: 'line',
        startPointId: 'rp',
        endPointId: 'p1',
        construction: false,
        reference: true,
      }),
    );
    expect(
      planEntityMove(store.getDocument(), 'sk', ['rp'], { x: 5, y: 0, z: 0 }, solver),
    ).toMatchObject({
      ok: false,
      reason: 'locked',
    });
    expect(
      planEntityMove(store.getDocument(), 'sk', ['rl'], { x: 5, y: 0, z: 0 }, solver),
    ).toMatchObject({
      ok: false,
      reason: 'locked',
    });
  });

  it('previewMove returns solid, sketch, plane and entity offsets matching applyMoveDelta without mutating the store', () => {
    const { store, env, xyId } = seed();
    addRect(store, 'sk', xyId, 'Sketch 2');
    addExtrude(store, 'sk', 'ex-1');
    const customPlane: PlaneNode = {
      id: 'pl-1',
      kind: 'plane',
      name: 'Offset Plane',
      parentId: store.getDocument().activeComponentId,
      visible: true,
      locked: false,
      originMm: { x: 0, y: 0, z: 12 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
      source: { kind: 'offset', referencePlaneId: xyId, offsetMm: 12 },
    };
    store.dispatch(addNodeCommand(customPlane));
    const docBefore = store.getDocument();

    const solidPreview = previewMove(sel({ solids: ['ex-1'] }), { x: 15, y: 0, z: 0 }, env);
    expect(solidPreview).toEqual({
      ok: true,
      solid: { featureIds: ['ex-1'], deltaMm: { x: 15, y: 0, z: 0 } },
      sketches: [],
      planes: [],
      entities: null,
    });

    const sketchPreview = previewMove(sel({ sketches: ['sk'] }), { x: 0, y: 10, z: 0 }, env);
    expect(sketchPreview).toEqual({
      ok: true,
      solid: null,
      sketches: [{ sketchId: 'sk', deltaMm: { x: 0, y: 10, z: 0 } }],
      planes: [],
      entities: null,
    });

    const planePreview = previewMove(sel({ planes: ['pl-1'] }), { x: 0, y: 0, z: 5 }, env);
    expect(planePreview).toEqual({
      ok: true,
      solid: null,
      sketches: [],
      planes: [{ planeId: 'pl-1', deltaMm: { x: 0, y: 0, z: 5 } }],
      entities: null,
    });

    expect(previewMove(EMPTY_MOVE_SELECTION, { x: 1, y: 0, z: 0 }, env)).toMatchObject({
      ok: false,
      reason: 'empty',
    });
    expect(previewMove(sel({ solids: ['ex-1'] }), { x: 0, y: 0, z: 0 }, env)).toMatchObject({
      ok: false,
      reason: 'rejected',
    });
    expect(store.getDocument()).toBe(docBefore);

    const entSel = sel({ entities: { sketchId: 'sk', entityIds: ['p0'] } });
    const entPreview = previewMove(entSel, { x: 5, y: 3, z: 9 }, env);
    expect(entPreview.ok).toBe(true);
    if (!entPreview.ok || !entPreview.entities) throw new Error('expected entity preview');
    expect(entPreview.entities.sketchId).toBe('sk');
    expect(entPreview.entities.deltaMm).toEqual({ x: 5, y: 3 });
    expect(entPreview.entities.positions.p0).toEqual({ x: 5, y: 3 });

    const applied = applyMoveDelta(entSel, { x: 5, y: 3, z: 9 }, env);
    expect(applied.ok).toBe(true);
    const skAfter = store.getDocument().nodes.sk as SketchNode;
    for (const [ptId, pos] of Object.entries(entPreview.entities.positions)) {
      const ent = skAfter.entities[ptId];
      expect(ent?.kind).toBe('point');
      if (ent?.kind === 'point') {
        expect(ent.xMm).toBeCloseTo(pos.x, 5);
        expect(ent.yMm).toBeCloseTo(pos.y, 5);
      }
    }
  });

  it('previewMove returns blocked MoveFailure and blockerIds matching applyMoveDelta', () => {
    const { store, env, xyId } = seed();
    addRect(store, 'sk', xyId);
    store.dispatch(
      addSketchConstraintCommand('sk', {
        id: 'fix-p0',
        kind: 'fix',
        entityIds: ['p0'],
      }),
    );
    store.dispatch(
      addSketchDimensionCommand('sk', {
        id: 'dim-w',
        kind: 'length',
        entityIds: ['l0'],
        value: 30,
        locked: true,
        reference: false,
        labelOffsetMm: { x: 0, y: 0 },
      }),
    );
    const blockedSel = sel({ entities: { sketchId: 'sk', entityIds: ['p1'] } });
    const prev = previewMove(blockedSel, { x: 10, y: 0, z: 0 }, env);
    const app = applyMoveDelta(blockedSel, { x: 10, y: 0, z: 0 }, env);
    expect(prev).toEqual(app);
    expect(prev).toMatchObject({ ok: false, reason: 'blocked', sketchId: 'sk' });
    if (prev.ok) throw new Error('expected blocked');
    expect(prev.blockerIds.length).toBeGreaterThan(0);
  });
});

describe('applyMoveEdit reopens and updates existing Move features in place', () => {
  it('updates solid Move delta and rotation in 1 undo step, skips no-ops, rejects zero/locked, and rebuilds deterministically', async () => {
    const { store, env, xyId } = seed();
    addRect(store, 'sk', xyId, 'Sketch 1');
    addExtrude(store, 'sk', 'ex-1');
    const created = applyMoveDelta(sel({ solids: ['ex-1'] }), { x: 20, y: 0, z: 0 }, env);
    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error('expected move');
    const moveId = created.featureIds[0] ?? '';
    const beforeEdit = store.getDocument();
    const depthBefore = store.getHistorySnapshot().undoDepth;

    // No-op edit writes 0 undo entries.
    const noop = applyMoveEdit(moveId, { x: 20, y: 0, z: 0 }, env);
    expect(noop.ok).toBe(true);
    expect(store.getHistorySnapshot().undoDepth).toBe(depthBefore);

    // Zero delta + zero rotation is rejected without mutating the document.
    expect(applyMoveEdit(moveId, { x: 0, y: 0, z: 0 }, env)).toMatchObject({
      ok: false,
      reason: 'rejected',
    });
    expect(store.getDocument()).toBe(beforeEdit);

    // Edit delta + rotation in place (1 undo step) and verify rebuildSignature + FakeKernel downstream Split.
    const sig1 = rebuildSignature(beforeEdit);
    const updated = applyMoveEdit(moveId, { x: 15, y: 0, z: 5 }, env, {
      rotationDeg: { x: 0, y: 0, z: 15 },
    });
    expect(updated.ok).toBe(true);
    expect(store.getHistorySnapshot().undoDepth).toBe(depthBefore + 1);
    const afterUpdate = store.getDocument();
    expect(moveRows(afterUpdate)).toHaveLength(1);
    expect(moveRows(afterUpdate)[0]).toMatchObject({
      id: moveId,
      deltaMm: { x: 15, y: 0, z: 5 },
      rotationDeg: { x: 0, y: 0, z: 15 },
    });
    const sig2 = rebuildSignature(afterUpdate);
    expect(sig2).not.toBe(sig1);

    // Rotation-only edit also changes rebuildSignature.
    expect(
      applyMoveEdit(moveId, { x: 15, y: 0, z: 5 }, env, {
        rotationDeg: { x: 0, y: 0, z: 30 },
      }).ok,
    ).toBe(true);
    expect(rebuildSignature(store.getDocument())).not.toBe(sig2);

    // Undo back to original Move 1, then redo back.
    expect(store.undo()).toBe('document');
    expect(store.undo()).toBe('document');
    expect(store.getDocument()).toEqual(beforeEdit);
    expect(store.redo()).toBe('document');
    expect(moveRows(store.getDocument())[0]?.deltaMm).toEqual({ x: 15, y: 0, z: 5 });

    // Locked body refuses edit.
    store.dispatch(setNodeLockedCommand('body-ex-1', true));
    expect(applyMoveEdit(moveId, { x: 5, y: 0, z: 0 }, env)).toMatchObject({
      ok: false,
      reason: 'locked',
    });

    // Deterministic FakeKernel rebuild across Extrude -> Move -> Split after editing Move.
    const kernel = createFakeKernel();
    const profiles: Record<string, KernelProfile2D> = {
      sk: {
        id: 'sk',
        closed: true,
        boundsMm: { minX: 0, minY: 0, maxX: 30, maxY: 20 },
        loopsMm: [
          {
            pointsMm: [
              { x: 0, y: 0 },
              { x: 30, y: 0 },
              { x: 30, y: 20 },
              { x: 0, y: 20 },
            ],
          },
        ],
      },
    };
    const comp = getComponentNode(afterUpdate, afterUpdate.activeComponentId);
    const features = [
      ...(comp?.features ?? []),
      {
        id: 'sp-down',
        name: 'Split 1',
        suppressed: false,
        kind: 'split' as const,
        bodyId: 'ex-1',
        tool: { kind: 'plane' as const, plane: 'YZ' as const, offsetMm: 25 },
        keep: 'both' as const,
      },
    ];
    const rebuilt = await kernel.rebuild({ profiles, features });
    expect(rebuilt.status).toBe('ok');
    expect(rebuilt.shapes).toHaveLength(2);
  });

  it('updates plane, sketch, and entity Move features in place and reverses cleanly on undo', () => {
    const { store, env, xyId } = seed();
    addRect(store, 'sk', xyId, 'Sketch 1');
    store.dispatch(
      addNodeCommand({
        id: 'pl-1',
        kind: 'plane',
        name: 'Plane 1',
        parentId: store.getDocument().activeComponentId,
        visible: true,
        locked: false,
        originMm: { x: 0, y: 0, z: 5 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
        source: { kind: 'offset', referencePlaneId: xyId, offsetMm: 5 },
      }),
    );

    const planeRes = applyMoveDelta(sel({ planes: ['pl-1'] }), { x: 0, y: 0, z: 4 }, env);
    const sketchRes = applyMoveDelta(sel({ sketches: ['sk'] }), { x: 10, y: 0, z: 0 }, env);
    const entRes = applyMoveDelta(
      sel({ entities: { sketchId: 'sk', entityIds: ['p0'] } }),
      { x: 3, y: 2, z: 0 },
      env,
    );
    if (!planeRes.ok || !sketchRes.ok || !entRes.ok) throw new Error('expected setup moves');
    const planeMv = planeRes.featureIds[0] ?? '';
    const sketchMv = sketchRes.featureIds[0] ?? '';
    const entMv = entRes.featureIds[0] ?? '';
    const beforeEdits = store.getDocument();

    expect(applyMoveEdit(planeMv, { x: 2, y: 0, z: 10 }, env).ok).toBe(true);
    expect(planeOf(store.getDocument(), 'pl-1').originMm).toEqual({ x: 2, y: 0, z: 15 });

    expect(applyMoveEdit(sketchMv, { x: 14, y: 5, z: 0 }, env, { unlockPlane: true }).ok).toBe(
      true,
    );
    const skPlane = planeOf(store.getDocument(), sketchOf(store.getDocument(), 'sk').planeId);
    expect(skPlane.originMm).toEqual({ x: 14, y: 5, z: 0 });

    expect(applyMoveEdit(entMv, { x: 7, y: -1, z: 99 }, env).ok).toBe(true);
    expect(pointOf(store.getDocument(), 'sk', 'p0')).toEqual({ x: 7, y: -1 });
    expect(moveRows(store.getDocument()).find((m) => m.id === entMv)?.deltaMm).toEqual({
      x: 7,
      y: -1,
      z: 0,
    });

    expect(store.undo()).toBe('document');
    expect(store.undo()).toBe('document');
    expect(store.undo()).toBe('document');
    expect(store.getDocument()).toEqual(beforeEdits);
  });

  it('commits uniform solid scaling, updates FakeKernel bbox/volume, edits scale, and blocks non-uniform B-Rep commit', async () => {
    const { store, env, xyId } = seed();
    addRect(store, 'sk', xyId, 'Sketch 1');
    addExtrude(store, 'sk', 'ex-1');
    const before = store.getDocument();

    // Non-uniform solid scale is rejected while nonUniformBrepScale flag is off
    expect(
      planSolidMove(store.getDocument(), ['ex-1'], { x: 0, y: 0, z: 0 }, undefined, {
        x: 2,
        y: 1,
        z: 1,
      }),
    ).toMatchObject({ ok: false, reason: 'rejected' });

    // Uniform solid scale 2x succeeds and names the feature "Scale 1 · ..."
    const applied = applyMoveDelta(sel({ solids: ['ex-1'] }), { x: 0, y: 0, z: 0 }, env, {
      scale: { x: 2, y: 2, z: 2 },
    });
    expect(applied.ok).toBe(true);
    const mv = moveRows(store.getDocument())[0];
    expect(mv?.name).toContain('Scale');
    expect(mv?.scale).toEqual({ x: 2, y: 2, z: 2 });

    const kernel = createFakeKernel();
    const profiles: Record<string, KernelProfile2D> = {
      sk: {
        id: 'sk',
        closed: true,
        boundsMm: { minX: 0, minY: 0, maxX: 30, maxY: 20 },
        loopsMm: [
          {
            pointsMm: [
              { x: 0, y: 0 },
              { x: 30, y: 0 },
              { x: 30, y: 20 },
              { x: 0, y: 20 },
            ],
          },
        ],
      },
    };
    const comp = getComponentNode(store.getDocument(), store.getDocument().activeComponentId);
    const rebuilt = await kernel.rebuild({ profiles, features: comp?.features ?? [] });
    expect(rebuilt.status).toBe('ok');
    expect(rebuilt.shapes[0]?.volumeMm3).toBeCloseTo(30 * 20 * 10 * 8, 2);

    // Editing scale in place updates feature scale and Undo reverses cleanly
    expect(
      applyMoveEdit(mv?.id ?? '', { x: 0, y: 0, z: 0 }, env, {
        scale: { x: 0.5, y: 0.5, z: 0.5 },
      }).ok,
    ).toBe(true);
    expect(moveRows(store.getDocument())[0]?.scale).toEqual({ x: 0.5, y: 0.5, z: 0.5 });

    expect(store.undo()).toBe('document');
    expect(store.undo()).toBe('document');
    expect(store.getDocument()).toEqual(before);
  });

  it('persists, updates, clears, and signature-tracks custom pivotMm on MoveFeature', () => {
    const { store, env, xyId } = seed();
    addRect(store, 'sk', xyId, 'Sketch 1');
    addExtrude(store, 'sk', 'ex-1');

    const cornerPivot = { x: 0, y: 0, z: 0 };
    const applied = applyMoveDelta(sel({ solids: ['ex-1'] }), { x: 0, y: 0, z: 0 }, env, {
      rotationDeg: { x: 0, y: 0, z: 90 },
      pivotMm: cornerPivot,
    });
    expect(applied.ok).toBe(true);
    const mv = moveRows(store.getDocument())[0];
    expect(mv?.pivotMm).toEqual(cornerPivot);

    const sig1 = rebuildSignature(store.getDocument());
    expect(
      applyMoveEdit(mv?.id ?? '', { x: 0, y: 0, z: 0 }, env, {
        rotationDeg: { x: 0, y: 0, z: 90 },
        pivotMm: { x: 15, y: 10, z: 0 },
      }).ok,
    ).toBe(true);
    expect(moveRows(store.getDocument())[0]?.pivotMm).toEqual({ x: 15, y: 10, z: 0 });
    const sig2 = rebuildSignature(store.getDocument());
    expect(sig2).not.toBe(sig1);

    expect(
      applyMoveEdit(mv?.id ?? '', { x: 0, y: 0, z: 0 }, env, {
        rotationDeg: { x: 0, y: 0, z: 90 },
        pivotMm: null,
      }).ok,
    ).toBe(true);
    expect(moveRows(store.getDocument())[0]?.pivotMm).toBeUndefined();
  });

  it('plans, applies, and edits Move/Rotate/Scale on derived Split (.A) and Pattern (.1) copy ids', () => {
    const { store, env, xyId } = seed();
    const doc = store.getDocument();
    const compId = doc.activeComponentId;
    addRect(store, 'sk', xyId, 'Sketch 1');
    addExtrude(store, 'sk', 'ex-1');
    store.dispatchBatch('Add split and pattern', [
      addFeatureCommand(compId, {
        id: 'sp-1',
        kind: 'split',
        name: 'Split 1',
        suppressed: false,
        bodyId: 'ex-1',
        tool: { kind: 'plane', plane: 'YZ', offsetMm: 10 },
        keep: 'both',
      }),
      addFeatureCommand(compId, {
        id: 'pat-1',
        kind: 'linear-pattern',
        name: 'Pattern 1',
        suppressed: false,
        bodyId: 'ex-1',
        direction: { kind: 'base', axis: 'x' },
        count: 2,
        distanceMode: 'spacing',
        distanceMm: 40,
        result: 'new-bodies',
      }),
    ]);

    const splitPlan = planSolidMove(
      store.getDocument(),
      ['sp-1.A'],
      { x: 12, y: 0, z: 0 },
      { x: 0, y: 0, z: 45 },
      { x: 1.5, y: 1.5, z: 1.5 },
      { x: 0, y: 0, z: 0 },
    );
    expect(splitPlan.ok).toBe(true);

    const applied = applyMoveDelta(sel({ solids: ['pat-1.1'] }), { x: 0, y: 20, z: 0 }, env, {
      rotationDeg: { x: 0, y: 0, z: 30 },
      scale: { x: 2, y: 2, z: 2 },
      pivotMm: { x: 40, y: 0, z: 0 },
    });
    expect(applied.ok).toBe(true);
    const mv = moveRows(store.getDocument())[0];
    expect(mv?.targetIds).toEqual(['pat-1.1']);
    expect(
      applyMoveEdit(mv?.id ?? '', { x: 5, y: 25, z: 0 }, env, {
        rotationDeg: { x: 0, y: 0, z: 60 },
        scale: { x: 1.25, y: 1.25, z: 1.25 },
        pivotMm: { x: 40, y: 0, z: 0 },
      }).ok,
    ).toBe(true);
    expect(moveRows(store.getDocument())[0]).toMatchObject({
      deltaMm: { x: 5, y: 25, z: 0 },
      rotationDeg: { x: 0, y: 0, z: 60 },
      scale: { x: 1.25, y: 1.25, z: 1.25 },
      pivotMm: { x: 40, y: 0, z: 0 },
    });
  });

  it('translates a sketch circle and arc without changing radius, and keeps a tangent', () => {
    const { store, env, xyId } = seed();
    store.dispatch(createSketchCommand({ id: 'sk', planeId: xyId }));
    const add = (entity: Parameters<typeof addSketchEntityCommand>[1]) => {
      store.dispatch(addSketchEntityCommand('sk', entity));
    };
    add({ id: 'c', kind: 'point', xMm: 0, yMm: 5, construction: false });
    add({ id: 'cir', kind: 'circle', centerPointId: 'c', diameterMm: 10, construction: false });
    add({ id: 'a0', kind: 'point', xMm: 0, yMm: 0, construction: false });
    add({ id: 'a1', kind: 'point', xMm: 4, yMm: 4, construction: false });
    add({ id: 'a2', kind: 'point', xMm: 8, yMm: 0, construction: false });
    add({
      id: 'arc1',
      kind: 'arc',
      startPointId: 'a0',
      midPointId: 'a1',
      endPointId: 'a2',
      construction: false,
    });
    add({ id: 'e0', kind: 'point', xMm: -20, yMm: 0, construction: false });
    add({ id: 'e1', kind: 'point', xMm: 20, yMm: 0, construction: false });
    add({
      id: 'edge',
      kind: 'line',
      startPointId: 'e0',
      endPointId: 'e1',
      construction: false,
    });
    store.dispatch(
      addSketchConstraintCommand('sk', { id: 'tan', kind: 'tangent', entityIds: ['cir', 'edge'] }),
    );
    const circle = applyMoveDelta(
      { ...EMPTY_MOVE_SELECTION, entities: { sketchId: 'sk', entityIds: ['cir'] } },
      { x: 6, y: 0, z: 0 },
      env,
    );
    expect(circle.ok).toBe(true);
    const moved = store.getDocument().nodes['sk'];
    if (moved?.kind !== 'sketch') throw new Error('no sketch');
    expect(moved.entities['c']).toMatchObject({ xMm: 6, yMm: 5 });
    expect(moved.entities['cir']).toMatchObject({ diameterMm: 10 });
    expect(moved.constraints['tan']?.kind).toBe('tangent');
    expect(circle.ok && circle.note).toBeFalsy();
    expect(store.undo()).toBe('document');
    const arc = applyMoveDelta(
      { ...EMPTY_MOVE_SELECTION, entities: { sketchId: 'sk', entityIds: ['arc1'] } },
      { x: 3, y: 1, z: 0 },
      env,
    );
    expect(arc.ok).toBe(true);
    const afterArc = store.getDocument().nodes['sk'];
    if (afterArc?.kind !== 'sketch') throw new Error('no sketch');
    expect(afterArc.entities['a0']).toMatchObject({ xMm: 3, yMm: 1 });
    expect(afterArc.entities['a1']).toMatchObject({ xMm: 7, yMm: 5 });
    expect(afterArc.entities['a2']).toMatchObject({ xMm: 11, yMm: 1 });
    expect(store.undo()).toBe('document');
  });
});
