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
  setNodeLockedCommand,
  type DocumentStore,
  type IdGenerator,
  type NodeId,
  type PlaneNode,
  type ProjectDocument,
  type SketchNode,
} from '@3da/core';
import { initPlanegcsSolver, type PlanegcsSketchSolver } from '@3da/sketch';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  EMPTY_MOVE_SELECTION,
  applyMoveDelta,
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
