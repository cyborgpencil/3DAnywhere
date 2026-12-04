import { describe, expect, it } from 'vitest';
import {
  addSketchConstraintCommand,
  addSketchDimensionCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  getSketchNode,
  type ExtrudeFeature,
  type ProjectDocument,
} from '@3da/core';
import { initPlanegcsSolver } from '@3da/sketch';
import {
  buildCreateSketchOnFaceCommands,
  extractFaceBoundarySegments,
  planSyncSketchFaceReferences,
  type BuiltFaceResults,
  type FacePlane,
  type PickedSolidMesh,
} from './index';

const TOP_PLANE: FacePlane = {
  originMm: { x: 0, y: 0, z: 10 },
  normal: { x: 0, y: 0, z: 1 },
  xAxis: { x: 1, y: 0, z: 0 },
};

function makeQuadMesh(widthMm: number, heightMm: number, planar = true): PickedSolidMesh {
  const positionsMm = new Float32Array([
    0,
    0,
    10,
    widthMm / 2,
    0,
    10,
    widthMm,
    0,
    10,
    widthMm,
    heightMm,
    10,
    0,
    heightMm,
    10,
  ]);
  const indices = new Uint32Array([0, 1, 3, 0, 3, 4, 1, 2, 3]);
  return {
    handleId: 'handle-1',
    featureId: 'ex-1',
    mesh: {
      positionsMm,
      indices,
      triangleCount: 3,
      faceGroups: [{ start: 0, count: 3, faceId: 7, role: 'cap:end', planar, plane: TOP_PLANE }],
    },
  };
}

function makeFaceDoc(): { doc: ProjectDocument; built: BuiltFaceResults } {
  const doc0 = createDocument({ name: 'OffsetSyncTest' });
  const comp = doc0.nodes[doc0.activeComponentId];
  if (comp?.kind !== 'component') throw new Error('expected active component');
  const ex1: ExtrudeFeature = {
    id: 'ex-1',
    name: 'Extrude 1',
    kind: 'extrude',
    suppressed: false,
    sketchId: 'sk-1',
    profileId: null,
    distanceMm: 10,
    direction: 'positive',
  };
  return {
    doc: { ...doc0, nodes: { ...doc0.nodes, [comp.id]: { ...comp, features: [ex1] } } },
    built: {
      featureReports: [
        { featureId: 'ex-1', skipped: false, taggedFaces: [{ role: 'cap:end', plane: TOP_PLANE }] },
      ],
    },
  };
}

describe('face outline reference generation, regeneration, and fixed-copy fallback', () => {
  it('generates 4 merged reference lines/points, regenerates in place on rebuild, and falls back to fixed copy', async () => {
    const { doc: baseDoc, built } = makeFaceDoc();
    const store = createDocumentStore(baseDoc);
    let seq = 0;
    const nextId = () => `ref-${String(++seq)}`;
    const mesh60x40 = makeQuadMesh(60, 40);
    const segs = extractFaceBoundarySegments(mesh60x40, 7);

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
      segs,
    );
    expect(store.dispatchBatch('Create sketch on face', [...created.commands])).toBe(true);

    const sk = getSketchNode(store.getDocument(), created.sketchId);
    expect(sk).toBeDefined();
    if (!sk) return;
    const refPoints = Object.values(sk.entities).filter((e) => e.kind === 'point' && e.reference);
    const refLines = Object.values(sk.entities).filter((e) => e.kind === 'line' && e.reference);
    // Mid-edge tessellation vertex is collinear and merged into 4 corners + 4 lines.
    expect(refPoints).toHaveLength(4);
    expect(refLines).toHaveLength(4);

    // Find the right edge (x = 60) and add a user line 8 mm inside it (at x = 52).
    const rightEdge = refLines.find((ln) => {
      if (ln.kind !== 'line') return false;
      const a = sk.entities[ln.startPointId];
      const b = sk.entities[ln.endPointId];
      return a?.kind === 'point' && b?.kind === 'point' && a.xMm === 60 && b.xMm === 60;
    });
    expect(rightEdge).toBeDefined();
    if (!rightEdge || rightEdge.kind !== 'line') return;

    store.dispatchBatch('Add constrained user line', [
      addSketchEntityCommand(sk.id, {
        id: 'up-a',
        kind: 'point',
        xMm: 52,
        yMm: 10,
        construction: false,
      }),
      addSketchEntityCommand(sk.id, {
        id: 'up-b',
        kind: 'point',
        xMm: 52,
        yMm: 30,
        construction: false,
      }),
      addSketchEntityCommand(sk.id, {
        id: 'ul-1',
        kind: 'line',
        startPointId: 'up-a',
        endPointId: 'up-b',
        construction: false,
      }),
      addSketchConstraintCommand(sk.id, { id: 'c-v', kind: 'vertical', entityIds: ['ul-1'] }),
      addSketchConstraintCommand(sk.id, {
        id: 'c-hy',
        kind: 'horizontal',
        entityIds: [rightEdge.startPointId, 'up-a'],
      }),
      addSketchDimensionCommand(sk.id, {
        id: 'd-off',
        kind: 'distance',
        entityIds: ['up-a', rightEdge.id],
        value: 8,
        locked: true,
        reference: false,
        labelOffsetMm: { x: 0, y: 0 },
      }),
    ]);

    // Upstream resize 60 -> 70 mm regenerates references in place (same IDs) and re-solves user line to x = 62.
    const solver = await initPlanegcsSolver({ useDefaultLocateFile: true });
    try {
      const mesh70x40 = makeQuadMesh(70, 40);
      const syncPlan = planSyncSketchFaceReferences({
        doc: store.getDocument(),
        sketchId: sk.id,
        built,
        solids: [mesh70x40],
        nextId,
        solver,
      });
      expect(syncPlan?.status).toBe('linked');
      expect(syncPlan?.changed).toBe(true);
      expect(store.dispatchBatch('Update face references', [...(syncPlan?.commands ?? [])])).toBe(
        true,
      );

      const updated = getSketchNode(store.getDocument(), sk.id);
      const updatedLineIds = Object.values(updated?.entities ?? {})
        .filter((e) => e.kind === 'line' && e.reference)
        .map((e) => e.id)
        .sort();
      expect(updatedLineIds).toEqual(refLines.map((l) => l.id).sort());
      expect(updated?.entities['up-a']).toMatchObject({ xMm: 62 });

      // Fixed-copy fallback when host feature is suppressed or face is missing/non-planar.
      const suppressedDoc: ProjectDocument = {
        ...store.getDocument(),
        nodes: {
          ...store.getDocument().nodes,
          [store.getDocument().activeComponentId]: {
            ...(store.getDocument().nodes[store.getDocument().activeComponentId] as Extract<
              ProjectDocument['nodes'][string],
              { readonly kind: 'component' }
            >),
            features: [
              {
                id: 'ex-1',
                name: 'Extrude 1',
                kind: 'extrude',
                suppressed: true,
                sketchId: 'sk-1',
                profileId: null,
                distanceMm: 10,
                direction: 'positive',
              },
            ],
          },
        },
      };
      const fixedPlan = planSyncSketchFaceReferences({
        doc: suppressedDoc,
        sketchId: sk.id,
        built: { featureReports: [{ featureId: 'ex-1', skipped: true }] },
        solids: [],
        nextId,
        solver,
      });
      expect(fixedPlan?.status).toBe('fixed-copy');
      expect(fixedPlan?.changed).toBe(false);
      expect(fixedPlan?.commands).toHaveLength(0);
    } finally {
      solver.dispose();
    }
  });

  it('re-solves line-to-reference-line driving distance and updates Reference dim value on upstream rebuild', async () => {
    const { doc: baseDoc, built } = makeFaceDoc();
    const store = createDocumentStore(baseDoc);
    let seq = 0;
    const nextId = () => `ref-${String(++seq)}`;
    const segs = extractFaceBoundarySegments(makeQuadMesh(60, 40), 7);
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
      segs,
    );
    expect(store.dispatchBatch('Create sketch on face', [...created.commands])).toBe(true);
    const sk = getSketchNode(store.getDocument(), created.sketchId);
    expect(sk).toBeDefined();
    if (!sk) return;

    const refLines = Object.values(sk.entities).filter((e) => e.kind === 'line' && e.reference);
    const leftEdge = refLines.find((ln) => {
      if (ln.kind !== 'line') return false;
      const a = sk.entities[ln.startPointId];
      const b = sk.entities[ln.endPointId];
      return a?.kind === 'point' && b?.kind === 'point' && a.xMm === 0 && b.xMm === 0;
    });
    const rightEdge = refLines.find((ln) => {
      if (ln.kind !== 'line') return false;
      const a = sk.entities[ln.startPointId];
      const b = sk.entities[ln.endPointId];
      return a?.kind === 'point' && b?.kind === 'point' && a.xMm === 60 && b.xMm === 60;
    });
    expect(leftEdge).toBeDefined();
    expect(rightEdge).toBeDefined();
    if (!leftEdge || !rightEdge) return;

    store.dispatchBatch('Add sketch line with line-to-line reference distance', [
      addSketchEntityCommand(sk.id, {
        id: 'up-a',
        kind: 'point',
        xMm: 52,
        yMm: 10,
        construction: false,
      }),
      addSketchEntityCommand(sk.id, {
        id: 'up-b',
        kind: 'point',
        xMm: 52,
        yMm: 30,
        construction: false,
      }),
      addSketchEntityCommand(sk.id, {
        id: 'ul-1',
        kind: 'line',
        startPointId: 'up-a',
        endPointId: 'up-b',
        construction: false,
      }),
      addSketchConstraintCommand(sk.id, { id: 'c-v', kind: 'vertical', entityIds: ['ul-1'] }),
      addSketchDimensionCommand(sk.id, {
        id: 'd-drive',
        kind: 'distance',
        entityIds: ['ul-1', rightEdge.id],
        value: 8,
        locked: true,
        reference: false,
        labelOffsetMm: { x: 56, y: 20 },
      }),
      addSketchDimensionCommand(sk.id, {
        id: 'd-ref',
        kind: 'distance',
        entityIds: ['ul-1', leftEdge.id],
        value: 52,
        locked: false,
        reference: true,
        labelOffsetMm: { x: 26, y: 20 },
      }),
    ]);

    const solver = await initPlanegcsSolver({ useDefaultLocateFile: true });
    try {
      const syncPlan = planSyncSketchFaceReferences({
        doc: store.getDocument(),
        sketchId: sk.id,
        built,
        solids: [makeQuadMesh(70, 40)],
        nextId,
        solver,
      });
      expect(syncPlan?.status).toBe('linked');
      expect(syncPlan?.changed).toBe(true);
      expect(syncPlan?.featureName).toBe('Extrude 1');
      expect(store.dispatchBatch('Update face references', [...(syncPlan?.commands ?? [])])).toBe(
        true,
      );

      const updated = getSketchNode(store.getDocument(), sk.id);
      expect(updated?.entities['up-a']).toMatchObject({ xMm: 62 });
      expect(updated?.entities['up-b']).toMatchObject({ xMm: 62 });
      expect(updated?.dimensions['d-drive']?.value).toBe(8);
      expect(updated?.dimensions['d-ref']?.value).toBeCloseTo(62, 2);
    } finally {
      solver.dispose();
    }
  });
});
