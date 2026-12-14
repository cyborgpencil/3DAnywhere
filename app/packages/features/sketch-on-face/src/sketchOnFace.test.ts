import { describe, expect, it } from 'vitest';
import {
  addFeatureCommand,
  addSketchDimensionCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  findBasePlaneId,
  getSketchNode,
  type BooleanFeature,
  type CutFeature,
  type DirectEditFeature,
  type ExtrudeFeature,
  type MoveFeature,
  type ProjectDocument,
  type SketchLineEntity,
  type SketchPointEntity,
} from '@3da/core';
import { createFakeSolver, type SketchSolver } from '@3da/sketch';
import {
  buildCreateSketchOnFaceCommands,
  collectHistoryTaggedFaces,
  evaluateSelectedFaceForSketch,
  extractFaceBoundarySegments,
  matchPickedFace,
  planChangeSketchPlane,
  resolveFacePlane,
  resolveFacePlaneStatus,
  wouldSketchPlaneChangeCreateCycle,
  type BuiltFaceResults,
  type FacePlane,
  type PickedSolidMesh,
} from './index';

const TOP_PLANE: FacePlane = {
  originMm: { x: 0, y: 0, z: 10 },
  normal: { x: 0, y: 0, z: 1 },
  xAxis: { x: 1, y: 0, z: 0 },
};

const BOTTOM_PLANE: FacePlane = {
  originMm: { x: 0, y: 0, z: 0 },
  normal: { x: 0, y: 0, z: -1 },
  xAxis: { x: 1, y: 0, z: 0 },
};

function makeBoxDoc(withSecondFeature = false): {
  doc: ProjectDocument;
  ex1Id: string;
  cut2Id: string;
} {
  const doc0 = createDocument({ name: 'FaceTest' });
  const comp = doc0.nodes[doc0.activeComponentId];
  if (comp?.kind !== 'component') throw new Error('expected active component');
  const ex1: ExtrudeFeature = {
    id: 'ex-1',
    name: 'Extrude 1',
    kind: 'extrude',
    suppressed: false,
    sketchId: 'sketch-1',
    profileId: null,
    distanceMm: 10,
    direction: 'positive',
  };
  const cut2: CutFeature = {
    id: 'cut-2',
    name: 'Cut 1',
    kind: 'cut',
    suppressed: false,
    sketchId: 'sketch-2',
    profileId: null,
    distanceMm: 4,
    direction: 'negative',
    targetBodyIds: ['ex-1'],
  };
  const features = withSecondFeature ? [ex1, cut2] : [ex1];
  return {
    doc: {
      ...doc0,
      nodes: {
        ...doc0.nodes,
        [comp.id]: { ...comp, features },
      },
    },
    ex1Id: ex1.id,
    cut2Id: cut2.id,
  };
}

function makePlanarSolidMesh(opts?: {
  readonly featureId?: string | null;
  readonly role?: string;
  readonly planar?: boolean;
  readonly plane?: FacePlane;
}): PickedSolidMesh {
  const positionsMm = new Float32Array([0, 0, 10, 20, 0, 10, 20, 10, 10, 0, 10, 10]);
  const indices = new Uint32Array([0, 1, 2, 0, 2, 3]);
  return {
    handleId: 'handle-1',
    featureId: opts?.featureId ?? 'ex-1',
    mesh: {
      positionsMm,
      indices,
      triangleCount: 2,
      faceGroups: [
        {
          start: 0,
          count: 2,
          faceId: 7,
          role: opts?.role,
          planar: opts?.planar ?? true,
          plane: opts?.plane,
        },
      ],
    },
  };
}

describe('sketch-on-face feature helpers', () => {
  it('matches picked face planes against earliest history within tolerances and rejects misses', () => {
    const candidates = [
      { featureId: 'ex-1', role: 'cap:start', plane: BOTTOM_PLANE },
      { featureId: 'ex-1', role: 'cap:end', plane: TOP_PLANE },
      {
        featureId: 'cut-2',
        role: 'cap:start',
        plane: {
          originMm: { x: 5, y: 5, z: 10 },
          normal: { x: 0, y: 0, z: 1 },
          xAxis: { x: 1, y: 0, z: 0 },
        },
      },
    ] as const;

    // Tiny drift inside 1e-6 rad and 1e-4 mm matches earliest coplanar candidate (ex-1 cap:end).
    const hit = matchPickedFace(
      {
        originMm: { x: 8, y: 9, z: 10.00005 },
        normal: { x: 4e-7, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
      },
      candidates,
    );
    expect(hit).toEqual({
      featureId: 'ex-1',
      role: 'cap:end',
      plane: TOP_PLANE,
    });

    // Offset beyond 1e-4 mm does not match.
    const missOffset = matchPickedFace(
      { ...TOP_PLANE, originMm: { x: 0, y: 0, z: 10.001 } },
      candidates,
    );
    expect(missOffset).toBeNull();

    // Normal tilt beyond 1e-6 rad does not match.
    const missNormal = matchPickedFace(
      { ...TOP_PLANE, normal: { x: 1e-4, y: 0, z: 1 } },
      candidates,
    );
    expect(missNormal).toBeNull();
  });

  it('resolves live face planes, applies solid moves, and reports broken source reasons', () => {
    const { doc, ex1Id } = makeBoxDoc();
    const built: BuiltFaceResults = {
      featureReports: [
        {
          featureId: ex1Id,
          skipped: false,
          taggedFaces: [
            { role: 'cap:start', plane: BOTTOM_PLANE },
            { role: 'cap:end', plane: TOP_PLANE },
          ],
        },
      ],
    };
    const source = { kind: 'face', featureId: ex1Id, role: 'cap:end' } as const;
    expect(resolveFacePlane(doc, built, source)).toEqual(TOP_PLANE);

    // Move feature targeting ex-1 shifts the resolved plane origin.
    const comp = doc.nodes[doc.activeComponentId];
    if (comp?.kind !== 'component') throw new Error('expected comp');
    const move: MoveFeature = {
      id: 'mv-1',
      name: 'Move 1',
      kind: 'move',
      suppressed: false,
      targetKind: 'solid',
      targetIds: [ex1Id],
      deltaMm: { x: 2, y: -3, z: 5 },
    };
    const movedDoc: ProjectDocument = {
      ...doc,
      nodes: {
        ...doc.nodes,
        [comp.id]: { ...comp, features: [...comp.features, move] },
      },
    };
    expect(resolveFacePlane(movedDoc, built, source)?.originMm).toEqual({ x: 2, y: -3, z: 15 });

    // Missing role -> error state.
    const missingRole = resolveFacePlaneStatus(doc, built, {
      kind: 'face',
      featureId: ex1Id,
      role: 'side:gone',
    });
    expect(missingRole.ok).toBe(false);
    if (!missingRole.ok) expect(missingRole.reason).toBe('missing-role');

    // Suppressed feature -> error state.
    const suppressedDoc: ProjectDocument = {
      ...doc,
      nodes: {
        ...doc.nodes,
        [comp.id]: {
          ...comp,
          features: comp.features.map((f) => ({ ...f, suppressed: true })),
        },
      },
    };
    const suppressedStatus = resolveFacePlaneStatus(suppressedDoc, built, source);
    expect(suppressedStatus.ok).toBe(false);
    if (!suppressedStatus.ok) expect(suppressedStatus.reason).toBe('suppressed-feature');

    // Missing feature -> error state.
    const missingFeatDoc: ProjectDocument = {
      ...doc,
      nodes: { ...doc.nodes, [comp.id]: { ...comp, features: [] } },
    };
    const missingStatus = resolveFacePlaneStatus(missingFeatDoc, built, source);
    expect(missingStatus.ok).toBe(false);
    if (!missingStatus.ok) expect(missingStatus.reason).toBe('missing-feature');
  });

  it('evaluates picker enable/disable reasons and builds sketch-on-face commands', () => {
    const { doc, ex1Id, cut2Id } = makeBoxDoc(true);
    const built: BuiltFaceResults = {
      featureReports: [
        {
          featureId: ex1Id,
          skipped: false,
          taggedFaces: [{ role: 'cap:end', plane: TOP_PLANE }],
        },
        {
          featureId: cut2Id,
          skipped: false,
          taggedFaces: [],
        },
      ],
    };

    // Valid planar face (also tests coplanar matching from a downstream Cut solid).
    const cutSolid = makePlanarSolidMesh({
      featureId: cut2Id,
      planar: true,
      plane: { ...TOP_PLANE, originMm: { x: 4, y: 4, z: 10 } },
    });
    const okEval = evaluateSelectedFaceForSketch({
      doc,
      built,
      solids: [cutSolid],
      selectedSolids: [{ kind: 'face', handleId: 'handle-1', faceId: 7 }],
    });
    expect(okEval.ok).toBe(true);
    if (okEval.ok) {
      expect(okEval.label).toBe('Extrude 1 · top face');
      expect(okEval.featureId).toBe(ex1Id);
      expect(okEval.role).toBe('cap:end');

      let seq = 0;
      const created = buildCreateSketchOnFaceCommands(doc, okEval, () => `id-${String(++seq)}`);
      expect(created.commands).toHaveLength(2);
      expect(created.planeNode.visible).toBe(false);
      expect(created.planeNode.source).toEqual({
        kind: 'face',
        featureId: ex1Id,
        role: 'cap:end',
      });
    }

    // Body alone -> pick a planar face.
    const bodyEval = evaluateSelectedFaceForSketch({
      doc,
      built,
      solids: [cutSolid],
      selectedSolids: [{ kind: 'body', handleId: 'handle-1' }],
    });
    expect(bodyEval).toEqual({ ok: false, reason: 'pick a planar face' });

    // Curved face -> pick a planar face.
    const curvedSolid = makePlanarSolidMesh({ planar: false });
    const curvedEval = evaluateSelectedFaceForSketch({
      doc,
      built,
      solids: [curvedSolid],
      selectedSolids: [{ kind: 'face', handleId: 'handle-1', faceId: 7 }],
    });
    expect(curvedEval).toEqual({ ok: false, reason: 'pick a planar face' });

    // Planar untagged/unmatched face -> face has no stable reference yet.
    const untaggedSolid = makePlanarSolidMesh({
      featureId: cut2Id,
      planar: true,
      plane: { ...TOP_PLANE, originMm: { x: 0, y: 0, z: 99 } },
    });
    const noRefEval = evaluateSelectedFaceForSketch({
      doc,
      built,
      solids: [untaggedSolid],
      selectedSolids: [{ kind: 'face', handleId: 'handle-1', faceId: 7 }],
    });
    expect(noRefEval).toEqual({ ok: false, reason: 'face has no stable reference yet' });

    // Boundary segments on the quad face return 4 perimeter edges.
    expect(extractFaceBoundarySegments(cutSolid, 7)).toHaveLength(4);
  });

  it('resolves face-attached plane from pre-merge source output after Join and Boolean Union', () => {
    const doc0 = createDocument({ name: 'LBracketUnion' });
    const comp = doc0.nodes[doc0.activeComponentId];
    if (comp?.kind !== 'component') throw new Error('expected component');
    const ex1: ExtrudeFeature = {
      id: 'ex-1',
      name: 'Extrude 1',
      kind: 'extrude',
      suppressed: false,
      sketchId: 'sk-1',
      profileId: null,
      distanceMm: 5,
      direction: 'positive',
      operation: 'new-body',
    };
    const ex2: ExtrudeFeature = {
      id: 'ex-2',
      name: 'Extrude 2',
      kind: 'extrude',
      suppressed: false,
      sketchId: 'sk-2',
      profileId: null,
      distanceMm: 45,
      direction: 'positive',
      operation: 'join',
      targetBodyIds: ['ex-1'],
    };
    const ex3: ExtrudeFeature = {
      id: 'ex-3',
      name: 'Extrude 3',
      kind: 'extrude',
      suppressed: false,
      sketchId: 'sk-3',
      profileId: null,
      distanceMm: 8,
      direction: 'positive',
      operation: 'new-body',
    };
    const bool1: BooleanFeature = {
      id: 'bool-1',
      name: 'Union 1',
      kind: 'boolean',
      suppressed: false,
      operation: 'union',
      targetBodyId: 'ex-1',
      toolBodyIds: ['ex-3'],
      keepTools: false,
    };
    const doc: ProjectDocument = {
      ...doc0,
      nodes: {
        ...doc0.nodes,
        [comp.id]: { ...comp, features: [ex1, ex2, ex3, bool1] },
      },
    };
    const preMergeBaseTop: FacePlane = {
      originMm: { x: 30, y: 20, z: 5 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
    };
    const uprightTop: FacePlane = {
      originMm: { x: 2.5, y: 20, z: 50 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
    };
    const discTop: FacePlane = {
      originMm: { x: 35, y: 20, z: 13 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
    };
    const trimmedBaseTop: FacePlane = {
      originMm: { x: 27.4, y: 20, z: 5 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
    };
    const built: BuiltFaceResults = {
      featureReports: [
        {
          featureId: 'ex-1',
          skipped: false,
          taggedFaces: [{ role: 'cap:end', plane: preMergeBaseTop, sourceFeatureId: 'ex-1' }],
        },
        {
          featureId: 'ex-2',
          skipped: false,
          taggedFaces: [
            { role: 'cap:end', plane: uprightTop, sourceFeatureId: 'ex-2' },
            { role: 'cap:end', plane: trimmedBaseTop, sourceFeatureId: 'ex-1' },
          ],
        },
        {
          featureId: 'ex-3',
          skipped: false,
          taggedFaces: [{ role: 'cap:end', plane: discTop, sourceFeatureId: 'ex-3' }],
        },
        {
          featureId: 'bool-1',
          skipped: false,
          taggedFaces: [
            { role: 'cap:end', plane: uprightTop, sourceFeatureId: 'ex-2' },
            { role: 'cap:end', plane: discTop, sourceFeatureId: 'ex-3' },
            { role: 'cap:end', plane: trimmedBaseTop, sourceFeatureId: 'ex-1' },
          ],
        },
      ],
      shapes: [
        {
          featureId: 'ex-1',
          faces: [
            { role: 'cap:end', sourceFeatureId: 'ex-2', planar: true, plane: uprightTop },
            { role: 'cap:end', sourceFeatureId: 'ex-3', planar: true, plane: discTop },
            { role: 'cap:end', sourceFeatureId: 'ex-1', planar: true, plane: trimmedBaseTop },
          ],
        },
      ],
    };

    const resolved = resolveFacePlaneStatus(doc, built, {
      kind: 'face',
      featureId: 'ex-1',
      role: 'cap:end',
    });
    expect(resolved).toEqual({ ok: true, plane: preMergeBaseTop });

    const history = collectHistoryTaggedFaces(doc, built, 'ex-1');
    expect(history.find((h) => h.featureId === 'ex-1' && h.role === 'cap:end')?.plane).toEqual(
      preMergeBaseTop,
    );

    // A downstream DirectEdit on ex-1 cap:end resolves strictly to f.sourceFeatureId === 'ex-1'.
    const de: DirectEditFeature = {
      id: 'direct-edit-1',
      name: 'Direct Edit 1',
      kind: 'direct-edit',
      suppressed: false,
      bodyId: 'ex-1',
      mode: 'push-pull',
      face: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
      distanceMm: 2,
    };
    const deDoc: ProjectDocument = {
      ...doc,
      nodes: {
        ...doc.nodes,
        [comp.id]: { ...comp, features: [ex1, ex2, ex3, bool1, de] },
      },
    };
    const deResolved = resolveFacePlaneStatus(deDoc, built, {
      kind: 'face',
      featureId: 'ex-1',
      role: 'cap:end',
    });
    expect(deResolved).toEqual({ ok: true, plane: trimmedBaseTop });
  });
});

describe('SP2: Change sketch plane (re-seat, sync references/projections, cycle & conflict guard)', () => {
  const SIDE_RIGHT: FacePlane = {
    originMm: { x: 40, y: 0, z: 0 },
    normal: { x: 1, y: 0, z: 0 },
    xAxis: { x: 0, y: 1, z: 0 },
  };

  function seedBoxWithFaceSketch() {
    let seq = 0;
    const nextId = () => `sp2-${String(++seq)}`;
    const store = createDocumentStore(createDocument());
    const ex1: ExtrudeFeature = {
      id: 'ex-1',
      name: 'Extrude 1',
      suppressed: false,
      kind: 'extrude',
      sketchId: 'sk-1',
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
    };
    store.dispatch(addFeatureCommand(store.getDocument().activeComponentId, ex1));

    const created = buildCreateSketchOnFaceCommands(
      store.getDocument(),
      {
        ok: true,
        label: 'Extrude 1 · top face',
        featureId: 'ex-1',
        role: 'cap:end',
        plane: TOP_PLANE,
      },
      nextId,
      [
        { a: { x: 0, y: 0, z: 10 }, b: { x: 40, y: 0, z: 10 } },
        { a: { x: 40, y: 0, z: 10 }, b: { x: 40, y: 30, z: 10 } },
        { a: { x: 40, y: 30, z: 10 }, b: { x: 0, y: 30, z: 10 } },
        { a: { x: 0, y: 30, z: 10 }, b: { x: 0, y: 0, z: 10 } },
      ],
    );
    const up0: SketchPointEntity = { id: 'u0', kind: 'point', xMm: 8, yMm: 6, construction: false };
    const up1: SketchPointEntity = {
      id: 'u1',
      kind: 'point',
      xMm: 22,
      yMm: 6,
      construction: false,
    };
    const ul0: SketchLineEntity = {
      id: 'ul0',
      kind: 'line',
      startPointId: 'u0',
      endPointId: 'u1',
      construction: false,
    };
    store.dispatchBatch('Create face sketch + user line', [
      ...created.commands,
      addSketchEntityCommand(created.sketchId, up0),
      addSketchEntityCommand(created.sketchId, up1),
      addSketchEntityCommand(created.sketchId, ul0),
    ]);
    return { store, sketchId: created.sketchId, oldPlaneId: created.planeId, nextId };
  }

  it('detects direct and transitive dependency cycles cleanly', () => {
    const { store, sketchId } = seedBoxWithFaceSketch();
    const ex2: ExtrudeFeature = {
      id: 'ex-2',
      name: 'Extrude 2',
      suppressed: false,
      kind: 'extrude',
      sketchId,
      profileId: null,
      distanceMm: 5,
      direction: 'positive',
    };
    store.dispatch(addFeatureCommand(store.getDocument().activeComponentId, ex2));
    let seq = 0;
    const sk3 = buildCreateSketchOnFaceCommands(
      store.getDocument(),
      {
        ok: true,
        label: 'Extrude 2 · top face',
        featureId: 'ex-2',
        role: 'cap:end',
        plane: TOP_PLANE,
      },
      () => `c-${String(++seq)}`,
    );
    const ex3: ExtrudeFeature = {
      id: 'ex-3',
      name: 'Extrude 3',
      suppressed: false,
      kind: 'extrude',
      sketchId: sk3.sketchId,
      profileId: null,
      distanceMm: 5,
      direction: 'positive',
    };
    store.dispatchBatch('Downstream chain', [
      ...sk3.commands,
      addFeatureCommand(store.getDocument().activeComponentId, ex3),
    ]);

    const doc = store.getDocument();
    expect(wouldSketchPlaneChangeCreateCycle(doc, sketchId, 'ex-2')).toEqual({
      cycle: true,
      featureName: 'Extrude 2',
    });
    expect(wouldSketchPlaneChangeCreateCycle(doc, sketchId, 'ex-3')).toEqual({
      cycle: true,
      featureName: 'Extrude 3',
    });
    expect(wouldSketchPlaneChangeCreateCycle(doc, sketchId, 'ex-1')).toEqual({ cycle: false });
  });

  it('re-seats a sketch from one face to another, keeps 2D coordinates, rebuilds references, and undoes in one step', () => {
    const { store, sketchId, oldPlaneId, nextId } = seedBoxWithFaceSketch();
    const doc = store.getDocument();
    const sideSegments = [
      { a: { x: 40, y: 0, z: 0 }, b: { x: 40, y: 30, z: 0 } },
      { a: { x: 40, y: 30, z: 0 }, b: { x: 40, y: 30, z: 10 } },
      { a: { x: 40, y: 30, z: 10 }, b: { x: 40, y: 0, z: 10 } },
      { a: { x: 40, y: 0, z: 10 }, b: { x: 40, y: 0, z: 0 } },
    ];
    const plan = planChangeSketchPlane({
      doc,
      sketchId,
      target: {
        kind: 'face',
        evaluation: {
          ok: true,
          label: 'Extrude 1 · right face',
          featureId: 'ex-1',
          role: 'side:e-right',
          plane: SIDE_RIGHT,
        },
        worldSegments: sideSegments,
      },
      built: null,
      solids: [],
      nextId,
      solver: createFakeSolver(),
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;

    store.dispatchBatch('Change sketch plane', [...plan.commands]);
    const nextSketch = getSketchNode(store.getDocument(), sketchId);
    expect(nextSketch?.planeId).toBe(plan.targetPlaneId);
    expect(nextSketch?.planeId).not.toBe(oldPlaneId);
    // User line kept exact 2D coordinates.
    expect(nextSketch?.entities['u0']).toMatchObject({ xMm: 8, yMm: 6 });
    expect(nextSketch?.entities['u1']).toMatchObject({ xMm: 22, yMm: 6 });
    // Reference outline rebuilt to side face extents (30 x 10 in local plane coords).
    const refXs = Object.values(nextSketch?.entities ?? {})
      .filter((e): e is SketchPointEntity => e.kind === 'point' && e.reference === true)
      .map((p) => p.xMm);
    expect(Math.max(...refXs)).toBeCloseTo(30, 3);

    // One undo step restores original plane and top-face outline.
    expect(store.undo()).toBe('document');
    const undone = getSketchNode(store.getDocument(), sketchId);
    expect(undone?.planeId).toBe(oldPlaneId);
    const undoneXs = Object.values(undone?.entities ?? {})
      .filter((e): e is SketchPointEntity => e.kind === 'point' && e.reference === true)
      .map((p) => p.xMm);
    expect(Math.max(...undoneXs)).toBeCloseTo(40, 3);
  });

  it('re-seats to a base plane clearing face references and resyncs linked projections', () => {
    const { store, sketchId, nextId } = seedBoxWithFaceSketch();
    const ref = { featureId: 'ex-1', roleA: 'cap:end', roleB: 'side:e-bot' };
    const lp0: SketchPointEntity = {
      id: 'lp0',
      kind: 'point',
      xMm: 0,
      yMm: 0,
      construction: false,
      reference: true,
      projectedFrom: { ref },
    };
    const lp1: SketchPointEntity = {
      id: 'lp1',
      kind: 'point',
      xMm: 40,
      yMm: 0,
      construction: false,
      reference: true,
      projectedFrom: { ref },
    };
    const ll0: SketchLineEntity = {
      id: 'll0',
      kind: 'line',
      startPointId: 'lp0',
      endPointId: 'lp1',
      construction: false,
      reference: true,
      projectedFrom: { ref },
    };
    store.dispatchBatch('Add linked projection', [
      addSketchEntityCommand(sketchId, lp0),
      addSketchEntityCommand(sketchId, lp1),
      addSketchEntityCommand(sketchId, ll0),
    ]);

    const doc = store.getDocument();
    const xzId = findBasePlaneId(doc, 'XZ') ?? '';
    const solidWithRightSide: PickedSolidMesh = {
      handleId: 'h1',
      featureId: 'ex-1',
      mesh: {
        positionsMm: new Float32Array(0),
        indices: new Uint32Array(0),
        triangleCount: 0,
        edgePositionsMm: new Float32Array([0, 0, 10, 40, 0, 10]),
        edgeGroups: [{ start: 0, count: 2, edgeId: 1, ref }],
      } as PickedSolidMesh['mesh'],
    };
    const plan = planChangeSketchPlane({
      doc,
      sketchId,
      target: { kind: 'plane', planeId: xzId },
      built: null,
      solids: [solidWithRightSide],
      nextId,
      solver: createFakeSolver(),
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    store.dispatchBatch('Change sketch plane', [...plan.commands]);

    const after = getSketchNode(store.getDocument(), sketchId);
    expect(after?.planeId).toBe(xzId);
    // Face-outline references (non-projectedFrom) were cleared, while linked projection synced onto XZ (z=10 -> y=10 or -10).
    expect(
      Object.values(after?.entities ?? {}).some(
        (e) => e.reference === true && !('projectedFrom' in e && e.projectedFrom),
      ),
    ).toBe(false);
    const syncedPt = after?.entities['lp0'];
    expect(syncedPt?.kind === 'point' && Math.abs(syncedPt.yMm)).toBeCloseTo(10, 3);
  });

  it('refuses plane change cleanly when solver finds sketch over-constrained or target creates a cycle', () => {
    const { store, sketchId, oldPlaneId, nextId } = seedBoxWithFaceSketch();
    store.dispatch(
      addSketchDimensionCommand(sketchId, {
        id: 'dim-block',
        kind: 'distance',
        entityIds: ['u0', 'u1'],
        value: 14,
        locked: true,
        reference: false,
        labelOffsetMm: { x: 0, y: 0 },
      }),
    );
    const doc = store.getDocument();
    const blockingSolver: SketchSolver = {
      solve: () => ({
        status: 'over-constrained',
        ok: false,
        dof: 0,
        positions: {},
        conflicts: [{ id: 'u0', source: 'constraint', reason: 'Over-constrained', relatedIds: [] }],
        redundantIds: [],
        blockerIds: ['dim-missing'],
      }),
    };
    const blocked = planChangeSketchPlane({
      doc,
      sketchId,
      target: {
        kind: 'face',
        evaluation: {
          ok: true,
          label: 'Extrude 1 · right face',
          featureId: 'ex-1',
          role: 'side:e-right',
          plane: SIDE_RIGHT,
        },
      },
      built: null,
      solids: [],
      nextId,
      solver: blockingSolver,
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.reason).toBe('over-constrained');
    }
    expect(getSketchNode(store.getDocument(), sketchId)?.planeId).toBe(oldPlaneId);

    // Cycle target leaves document unchanged.
    store.dispatch(
      addFeatureCommand(store.getDocument().activeComponentId, {
        id: 'ex-2',
        name: 'Extrude 2',
        suppressed: false,
        kind: 'extrude',
        sketchId,
        profileId: null,
        distanceMm: 5,
        direction: 'positive',
      }),
    );
    const cyc = planChangeSketchPlane({
      doc: store.getDocument(),
      sketchId,
      target: {
        kind: 'face',
        evaluation: {
          ok: true,
          label: 'Extrude 2 · top face',
          featureId: 'ex-2',
          role: 'cap:end',
          plane: TOP_PLANE,
        },
      },
      built: null,
      solids: [],
      nextId,
    });
    expect(cyc.ok).toBe(false);
    if (!cyc.ok) {
      expect(cyc.reason).toBe('cycle');
      expect(cyc.message).toContain('Extrude 2');
    }
  });
});
