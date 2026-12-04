import { describe, expect, it } from 'vitest';
import {
  createDocument,
  type CutFeature,
  type ExtrudeFeature,
  type MoveFeature,
  type ProjectDocument,
} from '@3da/core';
import {
  buildCreateSketchOnFaceCommands,
  evaluateSelectedFaceForSketch,
  extractFaceBoundarySegments,
  matchPickedFace,
  resolveFacePlane,
  resolveFacePlaneStatus,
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
});
