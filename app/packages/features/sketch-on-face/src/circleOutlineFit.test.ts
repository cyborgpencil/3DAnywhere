import {
  addFeatureCommand,
  addSketchDimensionCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  getSketchNode,
  type ExtrudeFeature,
  type PlaneNode,
  type SketchCircleEntity,
  type SketchPointEntity,
  type Vec2Mm,
} from '@3da/core';
import { initPlanegcsSolver } from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import {
  buildCanonicalFaceOutline2D,
  buildCreateSketchOnFaceCommands,
  detectFullCircleLoop2D,
  matchReferenceEntitiesInPlace,
  planSyncSketchFaceReferences,
  type BuiltFaceResults,
  type FacePlane,
  type PickedSolidMesh,
} from './index';
import type { WorldBoundarySegment } from './outline';

const TOP_PLANE: FacePlane = {
  originMm: { x: 0, y: 0, z: 8 },
  normal: { x: 0, y: 0, z: 1 },
  xAxis: { x: 1, y: 0, z: 0 },
};

function circleLoopPoints2D(cx: number, cy: number, radius: number, count: number): Vec2Mm[] {
  return Array.from({ length: count }, (_, i) => {
    const theta = (i * Math.PI * 2) / count;
    return { x: cx + radius * Math.cos(theta), y: cy + radius * Math.sin(theta) };
  });
}

function makeCircleTopSegs(
  cx: number,
  cy: number,
  z: number,
  radius: number,
  segments = 84,
): WorldBoundarySegment[] {
  const pts = circleLoopPoints2D(cx, cy, radius, segments);
  return pts.map((p, i) => {
    const next = pts[(i + 1) % pts.length];
    if (!next) throw new Error('Expected next circle vertex');
    return {
      a: { x: p.x, y: p.y, z },
      b: { x: next.x, y: next.y, z },
    };
  });
}

function makeDiscMesh(
  cx: number,
  cy: number,
  radius: number,
  z = 8,
  segments = 84,
): PickedSolidMesh {
  const positions: number[] = [cx, cy, z];
  const ring = circleLoopPoints2D(cx, cy, radius, segments);
  for (const pt of ring) {
    positions.push(pt.x, pt.y, z);
  }
  const indices: number[] = [];
  for (let i = 0; i < segments; i += 1) {
    const a = 1 + i;
    const b = 1 + ((i + 1) % segments);
    indices.push(0, a, b);
  }
  return {
    handleId: 'body-disc',
    featureId: 'ex-1',
    mesh: {
      positionsMm: new Float32Array(positions),
      indices: new Uint32Array(indices),
      triangleCount: segments,
      faceGroups: [
        {
          faceId: 7,
          start: 0,
          count: indices.length,
          planar: true,
          plane: { ...TOP_PLANE, originMm: { x: 0, y: 0, z } },
        },
      ],
    },
  };
}

describe('detectFullCircleLoop2D & circular face outline projection', () => {
  it('detects 84-segment circle loops and emits a reference circle + center with 0 line edges', () => {
    const segs = makeCircleTopSegs(41, 25, 8, 15, 84);
    const outline = buildCanonicalFaceOutline2D(segs, TOP_PLANE);
    expect(outline.circles).toEqual([{ center: { x: 41, y: 25 }, diameterMm: 30 }]);
    expect(outline.edges).toHaveLength(0);
    expect(outline.points).toHaveLength(0);
  });

  it('keeps straight edges on a rectangular face while detecting an interior circular hole loop', () => {
    const rectSegs: WorldBoundarySegment[] = [
      { a: { x: 0, y: 0, z: 8 }, b: { x: 60, y: 0, z: 8 } },
      { a: { x: 60, y: 0, z: 8 }, b: { x: 60, y: 40, z: 8 } },
      { a: { x: 60, y: 40, z: 8 }, b: { x: 0, y: 40, z: 8 } },
      { a: { x: 0, y: 40, z: 8 }, b: { x: 0, y: 0, z: 8 } },
    ];
    const holeSegs = makeCircleTopSegs(30, 20, 8, 5, 48);
    const outline = buildCanonicalFaceOutline2D([...rectSegs, ...holeSegs], TOP_PLANE);
    expect(outline.edges).toHaveLength(4);
    expect(outline.points).toHaveLength(4);
    expect(outline.circles).toEqual([{ center: { x: 30, y: 20 }, diameterMm: 10 }]);
  });

  it('rejects polygons (<16 segments), elongated slots, and D-shaped partial arcs', () => {
    expect(detectFullCircleLoop2D(circleLoopPoints2D(0, 0, 15, 6))).toBeNull();
    expect(detectFullCircleLoop2D(circleLoopPoints2D(0, 0, 15, 8))).toBeNull();

    // Stadium/slot: two semicircles separated by 20 mm straight runs
    const slotPts: Vec2Mm[] = [];
    for (let i = 0; i <= 16; i += 1) {
      const t = -Math.PI / 2 + (i * Math.PI) / 16;
      slotPts.push({ x: 10 + 5 * Math.cos(t), y: 5 * Math.sin(t) });
    }
    for (let i = 0; i <= 16; i += 1) {
      const t = Math.PI / 2 + (i * Math.PI) / 16;
      slotPts.push({ x: -10 + 5 * Math.cos(t), y: 5 * Math.sin(t) });
    }
    expect(detectFullCircleLoop2D(slotPts)).toBeNull();

    // Semicircle closed across its chord (D-shape)
    const semiPts: Vec2Mm[] = [];
    for (let i = 0; i <= 24; i += 1) {
      const t = (i * Math.PI) / 24;
      semiPts.push({ x: 15 * Math.cos(t), y: 15 * Math.sin(t) });
    }
    expect(detectFullCircleLoop2D(semiPts)).toBeNull();
  });

  it('preserves reference circle IDs and re-solves driving point-circle distance on upstream rebuild', async () => {
    let seq = 0;
    const nextId = () => `cir-${String(++seq)}`;
    const doc = createDocument({ idGenerator: nextId });
    const comp = doc.nodes[doc.activeComponentId];
    if (comp?.kind !== 'component') throw new Error('expected component');
    const source: PlaneNode['source'] = { kind: 'face', featureId: 'ex-1', role: 'cap:end' };
    const ex1: ExtrudeFeature = {
      id: 'ex-1',
      name: 'Extrude 1',
      kind: 'extrude',
      suppressed: false,
      sketchId: 'sk-1',
      profileId: null,
      distanceMm: 8,
      direction: 'positive',
    };
    const built: BuiltFaceResults = {
      featureReports: [
        {
          featureId: 'ex-1',
          skipped: false,
          taggedFaces: [{ role: 'cap:end', plane: TOP_PLANE }],
        },
      ],
    };
    const store = createDocumentStore(doc);
    expect(store.dispatch(addFeatureCommand(doc.activeComponentId, ex1))).toBe(true);
    const segs = makeCircleTopSegs(41, 25, 8, 15, 84);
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
    expect(store.dispatchBatch('Create disc face sketch', [...created.commands])).toBe(true);
    const plane = store.getDocument().nodes[created.planeId] as PlaneNode | undefined;
    expect(plane?.source).toEqual(source);

    const sk = getSketchNode(store.getDocument(), created.sketchId);
    expect(sk).toBeDefined();
    if (!sk) return;
    const refCircles = Object.values(sk.entities).filter(
      (e): e is SketchCircleEntity => e.kind === 'circle' && e.reference === true,
    );
    const refLines = Object.values(sk.entities).filter(
      (e) => e.kind === 'line' && e.reference === true,
    );
    expect(refCircles).toHaveLength(1);
    expect(refLines).toHaveLength(0);
    const discRef = refCircles[0];
    if (!discRef) throw new Error('expected reference circle');
    expect(discRef.diameterMm).toBeCloseTo(30, 2);
    const centerRef = sk.entities[discRef.centerPointId] as SketchPointEntity | undefined;
    expect(centerRef).toMatchObject({ kind: 'point', xMm: 41, yMm: 25, reference: true });

    // Re-matching exact outline reports no changes
    const unchanged = matchReferenceEntitiesInPlace(
      sk,
      buildCanonicalFaceOutline2D(segs, TOP_PLANE),
      nextId,
    );
    expect(unchanged.changed).toBe(false);

    // Add hole center inside disc at (50, 25) — 6 mm from Ø30 rim (41 + 15 - 6 = 50)
    store.dispatchBatch('Add hole center + 6 mm rim distance', [
      addSketchEntityCommand(sk.id, {
        id: 'hole-c',
        kind: 'point',
        xMm: 49,
        yMm: 25,
        construction: false,
      }),
      addSketchDimensionCommand(sk.id, {
        id: 'd-rim',
        kind: 'distance',
        entityIds: ['hole-c', discRef.id],
        value: 6,
        locked: true,
        reference: false,
        labelOffsetMm: { x: 53, y: 27 },
      }),
    ]);

    const solver = await initPlanegcsSolver({ useDefaultLocateFile: true });
    try {
      // Upstream disc grows from R15 (Ø30) to R18 (Ø36): 6 mm inward from R18 => x = 41 + 18 - 6 = 53
      const syncPlan = planSyncSketchFaceReferences({
        doc: store.getDocument(),
        sketchId: sk.id,
        built,
        solids: [makeDiscMesh(41, 25, 18, 8, 84)],
        nextId,
        solver,
      });
      expect(syncPlan?.changed).toBe(true);
      expect(syncPlan?.status).toBe('linked');
      expect(store.dispatchBatch('Sync grown disc', [...(syncPlan?.commands ?? [])])).toBe(true);

      const updated = getSketchNode(store.getDocument(), sk.id);
      const updatedCircle = updated?.entities[discRef.id] as SketchCircleEntity | undefined;
      expect(updatedCircle?.diameterMm).toBeCloseTo(36, 2);
      expect(updatedCircle?.centerPointId).toBe(discRef.centerPointId);
      expect((updated?.entities['hole-c'] as SketchPointEntity | undefined)?.xMm).toBeCloseTo(
        53,
        2,
      );
    } finally {
      solver.dispose();
    }
  });
});
