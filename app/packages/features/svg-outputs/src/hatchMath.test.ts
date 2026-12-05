import {
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  getSketchNode,
  type IdGenerator,
  type SketchNode,
  type Vec2Mm,
} from '@3da/core';
import { buildProfileRegions, detectSketchProfiles } from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import { applyHatchFill } from './hatchCommands';
import { formatHatchSubtitle, generateHatchForRegions } from './hatchMath';
import { HATCH_MAX_SEGMENTS, type HatchOptions, type HatchSegmentMm } from './hatchTypes';

function makeIdGen(): IdGenerator {
  let n = 0;
  return () => {
    n += 1;
    return `h-${String(n)}`;
  };
}

function createTestSketchStore(idGen = makeIdGen()) {
  const doc = createDocument({ idGenerator: idGen });
  const store = createDocumentStore(doc);
  const sketchId = idGen();
  store.dispatch(createSketchCommand({ id: sketchId, name: 'Sketch 1' }));
  return { store, sketchId, idGen };
}

function addRect(
  store: ReturnType<typeof createDocumentStore>,
  sketchId: string,
  idGen: IdGenerator,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
) {
  const pts = [
    { id: idGen(), kind: 'point' as const, xMm: x0, yMm: y0, construction: false },
    { id: idGen(), kind: 'point' as const, xMm: x1, yMm: y0, construction: false },
    { id: idGen(), kind: 'point' as const, xMm: x1, yMm: y1, construction: false },
    { id: idGen(), kind: 'point' as const, xMm: x0, yMm: y1, construction: false },
  ];
  for (const pt of pts) store.dispatch(addSketchEntityCommand(sketchId, pt));
  const lineIds: string[] = [];
  const p0 = pts[0];
  const p1 = pts[1];
  const p2 = pts[2];
  const p3 = pts[3];
  if (!p0 || !p1 || !p2 || !p3) throw new Error('Expected 4 rect corners');
  const pairs: readonly [string, string][] = [
    [p0.id, p1.id],
    [p1.id, p2.id],
    [p2.id, p3.id],
    [p3.id, p0.id],
  ];
  for (const [startPointId, endPointId] of pairs) {
    const lineId = idGen();
    lineIds.push(lineId);
    store.dispatch(
      addSketchEntityCommand(sketchId, {
        id: lineId,
        kind: 'line',
        startPointId,
        endPointId,
        construction: false,
      }),
    );
  }
  return { pointIds: pts.map((p) => p.id), lineIds };
}

function addCircle(
  store: ReturnType<typeof createDocumentStore>,
  sketchId: string,
  idGen: IdGenerator,
  cx: number,
  cy: number,
  diameterMm: number,
) {
  const centerId = idGen();
  const circleId = idGen();
  store.dispatch(
    addSketchEntityCommand(sketchId, {
      id: centerId,
      kind: 'point',
      xMm: cx,
      yMm: cy,
      construction: false,
    }),
  );
  store.dispatch(
    addSketchEntityCommand(sketchId, {
      id: circleId,
      kind: 'circle',
      centerPointId: centerId,
      diameterMm,
      construction: false,
    }),
  );
  return { centerId, circleId };
}

function pointToSegmentDist(pt: Vec2Mm, seg: HatchSegmentMm): number {
  const dx = seg.endMm.x - seg.startMm.x;
  const dy = seg.endMm.y - seg.startMm.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) return Math.hypot(pt.x - seg.startMm.x, pt.y - seg.startMm.y);
  const t = Math.max(
    0,
    Math.min(1, ((pt.x - seg.startMm.x) * dx + (pt.y - seg.startMm.y) * dy) / lenSq),
  );
  return Math.hypot(pt.x - (seg.startMm.x + t * dx), pt.y - (seg.startMm.y + t * dy));
}

function requireSketch(
  store: ReturnType<typeof createDocumentStore>,
  sketchId: string,
): SketchNode {
  const sk = getSketchNode(store.getDocument(), sketchId);
  if (!sk) throw new Error('Expected sketch');
  return sk;
}

describe('hatchMath & hatchCommands', () => {
  it('generates exact counts and endpoints for a 10x10 square at 0 and 45 degrees', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    addRect(store, sketchId, idGen, 0, 0, 10, 10);
    const sketch = requireSketch(store, sketchId);
    const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);
    expect(regions).toHaveLength(1);

    const res0 = generateHatchForRegions(sketch, regions, {
      spacingMm: 2,
      angleDeg: 0,
      crossHatch: false,
    });
    expect(res0.exceededCap).toBe(false);
    expect(res0.segments).toEqual([
      { startMm: { x: 0, y: 2 }, endMm: { x: 10, y: 2 } },
      { startMm: { x: 0, y: 4 }, endMm: { x: 10, y: 4 } },
      { startMm: { x: 0, y: 6 }, endMm: { x: 10, y: 6 } },
      { startMm: { x: 0, y: 8 }, endMm: { x: 10, y: 8 } },
    ]);

    const res45 = generateHatchForRegions(sketch, regions, {
      spacingMm: 2,
      angleDeg: 45,
      crossHatch: false,
    });
    expect(res45.exceededCap).toBe(false);
    expect(res45.segments).toHaveLength(7);
    const midDiag = res45.segments[3];
    expect(midDiag).toEqual({
      startMm: { x: 0, y: 0 },
      endMm: { x: 10, y: 10 },
    });
    const firstDiag = res45.segments[0];
    if (!firstDiag) throw new Error('Expected diagonal segment');
    const offset = 6 * Math.SQRT2;
    expect(firstDiag.startMm.x).toBeCloseTo(offset, 3);
    expect(firstDiag.startMm.y).toBeCloseTo(0, 3);
    expect(firstDiag.endMm.x).toBeCloseTo(10, 3);
    expect(firstDiag.endMm.y).toBeCloseTo(10 - offset, 3);
  });

  it('clips out circular holes and flattens arcs and splines at 0.05 mm', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    addRect(store, sketchId, idGen, -20, -20, 20, 20);
    addCircle(store, sketchId, idGen, 0, 0, 20);
    const sketch = requireSketch(store, sketchId);
    const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);
    expect(regions).toHaveLength(1);
    expect(regions[0]?.holes).toHaveLength(1);

    for (const angleDeg of [0, 45]) {
      const res = generateHatchForRegions(sketch, regions, {
        spacingMm: 2,
        angleDeg,
        crossHatch: false,
      });
      expect(res.segments.length).toBeGreaterThan(10);
      for (const seg of res.segments) {
        expect(pointToSegmentDist({ x: 0, y: 0 }, seg)).toBeGreaterThanOrEqual(10 - 0.06);
        const mid = {
          x: (seg.startMm.x + seg.endMm.x) / 2,
          y: (seg.startMm.y + seg.endMm.y) / 2,
        };
        expect(Math.hypot(mid.x, mid.y)).toBeGreaterThanOrEqual(10 - 0.06);
      }
    }

    // D-profile (line + arc) and closed spline flattening
    const dStore = createTestSketchStore();
    const pA = dStore.idGen();
    const pB = dStore.idGen();
    const pMid = dStore.idGen();
    dStore.store.dispatch(
      addSketchEntityCommand(dStore.sketchId, {
        id: pA,
        kind: 'point',
        xMm: 0,
        yMm: -10,
        construction: false,
      }),
    );
    dStore.store.dispatch(
      addSketchEntityCommand(dStore.sketchId, {
        id: pB,
        kind: 'point',
        xMm: 0,
        yMm: 10,
        construction: false,
      }),
    );
    dStore.store.dispatch(
      addSketchEntityCommand(dStore.sketchId, {
        id: pMid,
        kind: 'point',
        xMm: 10,
        yMm: 0,
        construction: false,
      }),
    );
    dStore.store.dispatch(
      addSketchEntityCommand(dStore.sketchId, {
        id: dStore.idGen(),
        kind: 'line',
        startPointId: pB,
        endPointId: pA,
        construction: false,
      }),
    );
    dStore.store.dispatch(
      addSketchEntityCommand(dStore.sketchId, {
        id: dStore.idGen(),
        kind: 'arc',
        startPointId: pA,
        endPointId: pB,
        midPointId: pMid,
        construction: false,
      }),
    );
    const dSketch = requireSketch(dStore.store, dStore.sketchId);
    const dRegions = buildProfileRegions(detectSketchProfiles(dSketch).profiles);
    const dRes = generateHatchForRegions(dSketch, dRegions, {
      spacingMm: 2,
      angleDeg: 0,
      crossHatch: false,
    });
    expect(dRes.segments.length).toBe(9);
    for (const seg of dRes.segments) {
      expect(seg.startMm.x).toBeCloseTo(0, 3);
      expect(Math.hypot(seg.endMm.x, seg.endMm.y)).toBeCloseTo(10, 1);
    }

    // Closed spline region
    const sStore = createTestSketchStore();
    const spPts = [
      { id: sStore.idGen(), kind: 'point' as const, xMm: 0, yMm: 0, construction: false },
      { id: sStore.idGen(), kind: 'point' as const, xMm: 20, yMm: 0, construction: false },
      { id: sStore.idGen(), kind: 'point' as const, xMm: 20, yMm: 20, construction: false },
      { id: sStore.idGen(), kind: 'point' as const, xMm: 0, yMm: 20, construction: false },
    ];
    const s0 = spPts[0];
    const s1 = spPts[1];
    const s2 = spPts[2];
    const s3 = spPts[3];
    if (!s0 || !s1 || !s2 || !s3) throw new Error('Expected 4 spline points');
    for (const pt of spPts) sStore.store.dispatch(addSketchEntityCommand(sStore.sketchId, pt));
    sStore.store.dispatch(
      addSketchEntityCommand(sStore.sketchId, {
        id: sStore.idGen(),
        kind: 'spline',
        controlPointIds: [s0.id, s1.id, s2.id, s3.id, s0.id],
        construction: false,
      }),
    );
    const sSketch = requireSketch(sStore.store, sStore.sketchId);
    const sRegions = buildProfileRegions(detectSketchProfiles(sSketch).profiles);
    const sRes = generateHatchForRegions(sSketch, sRegions, {
      spacingMm: 2,
      angleDeg: 0,
      crossHatch: false,
    });
    expect(sRes.segments.length).toBeGreaterThan(0);
  });

  it('doubles segment count when cross-hatch is enabled and clamps spacing to 0.10 mm minimum', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    addRect(store, sketchId, idGen, 0, 0, 10, 10);
    const sketch = requireSketch(store, sketchId);
    const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);

    const cross0 = generateHatchForRegions(sketch, regions, {
      spacingMm: 2,
      angleDeg: 0,
      crossHatch: true,
    });
    expect(cross0.segments).toHaveLength(8);

    const cross45 = generateHatchForRegions(sketch, regions, {
      spacingMm: 2,
      angleDeg: 45,
      crossHatch: true,
    });
    expect(cross45.segments).toHaveLength(14);

    const clamped = generateHatchForRegions(sketch, regions, {
      spacingMm: 0.02,
      angleDeg: 0,
      crossHatch: false,
    });
    expect(clamped.effectiveSpacingMm).toBe(0.1);
    expect(clamped.segments).toHaveLength(99);
  });

  it('reports exceededCap and suppresses segments when exceeding 20,000 segments', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    addRect(store, sketchId, idGen, 0, 0, 3000, 3000);
    const sketch = requireSketch(store, sketchId);
    const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);

    const capped = generateHatchForRegions(sketch, regions, {
      spacingMm: 0.1,
      angleDeg: 0,
      crossHatch: false,
    });
    expect(capped.exceededCap).toBe(true);
    expect(capped.totalCount).toBeGreaterThan(HATCH_MAX_SEGMENTS);
    expect(capped.segments).toHaveLength(0);

    const firstRegion = regions[0];
    if (!firstRegion) throw new Error('Expected region');
    const applyRes = applyHatchFill(
      store,
      sketchId,
      [firstRegion.outer.id],
      {
        spacingMm: 0.1,
        angleDeg: 0,
        crossHatch: false,
        outline: 'keep',
        putOn: 'same',
      },
      idGen,
    );
    expect(applyRes.ok).toBe(false);
    expect(applyRes.exceededCap).toBe(true);
  });

  it('removes only unshared outline entities when two regions share an edge', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    // Left square [0..10] x [0..10] and right square [10..20] x [0..10] sharing (10,0)-(10,10).
    const p00 = idGen();
    const p10 = idGen();
    const p11 = idGen();
    const p01 = idGen();
    const p20 = idGen();
    const p21 = idGen();
    for (const pt of [
      { id: p00, x: 0, y: 0 },
      { id: p10, x: 10, y: 0 },
      { id: p11, x: 10, y: 10 },
      { id: p01, x: 0, y: 10 },
      { id: p20, x: 20, y: 0 },
      { id: p21, x: 20, y: 10 },
    ]) {
      store.dispatch(
        addSketchEntityCommand(sketchId, {
          id: pt.id,
          kind: 'point',
          xMm: pt.x,
          yMm: pt.y,
          construction: false,
        }),
      );
    }
    const sharedEdge = idGen();
    const leftTop = idGen();
    const leftBot = idGen();
    const leftSide = idGen();
    const rightTop = idGen();
    const rightBot = idGen();
    const rightSide = idGen();
    for (const [id, s, e] of [
      [leftBot, p00, p10],
      [sharedEdge, p10, p11],
      [leftTop, p11, p01],
      [leftSide, p01, p00],
      [rightBot, p10, p20],
      [rightSide, p20, p21],
      [rightTop, p21, p11],
    ] as const) {
      store.dispatch(
        addSketchEntityCommand(sketchId, {
          id,
          kind: 'line',
          startPointId: s,
          endPointId: e,
          construction: false,
        }),
      );
    }

    const sketch = requireSketch(store, sketchId);
    const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);
    expect(regions).toHaveLength(2);
    const leftRegion = regions.find((r) => r.outer.centroidMm.x < 10);
    const rightRegion = regions.find((r) => r.outer.centroidMm.x > 10);
    if (!leftRegion || !rightRegion) throw new Error('Expected left and right regions');
    expect(formatHatchSubtitle(sketch, [leftRegion])).toBe('1 region · Cut');

    const res = applyHatchFill(
      store,
      sketchId,
      [leftRegion.outer.id],
      {
        spacingMm: 2,
        angleDeg: 0,
        crossHatch: false,
        outline: 'remove',
        putOn: 'same',
      },
      idGen,
    );
    expect(res.ok).toBe(true);
    expect(res.segmentCount).toBe(4);

    const after = requireSketch(store, sketchId);
    // Unshared left edges & left-only corners were removed; shared edge and right square remain.
    expect(after.entities[leftSide]).toBeUndefined();
    expect(after.entities[leftTop]).toBeUndefined();
    expect(after.entities[leftBot]).toBeUndefined();
    expect(after.entities[p00]).toBeUndefined();
    expect(after.entities[p01]).toBeUndefined();
    expect(after.entities[sharedEdge]).toBeDefined();
    expect(after.entities[rightTop]).toBeDefined();
    expect(after.entities[rightBot]).toBeDefined();
    expect(after.entities[rightSide]).toBeDefined();
    const afterRegions = buildProfileRegions(detectSketchProfiles(after).profiles);
    expect(afterRegions.some((r) => r.outer.centroidMm.x === rightRegion.outer.centroidMm.x)).toBe(
      true,
    );
  });

  it('creates a Hatch (Engrave) layer when requested and undoes in a single step', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    addRect(store, sketchId, idGen, 0, 0, 10, 10);
    const beforeDoc = store.getDocument();
    const beforeUndoDepth = store.getHistorySnapshot().undoDepth;
    const sketch = requireSketch(store, sketchId);
    const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);

    const opts: HatchOptions = {
      spacingMm: 2,
      angleDeg: 0,
      crossHatch: false,
      outline: 'keep',
      putOn: 'new',
    };
    const firstRegion = regions[0];
    if (!firstRegion) throw new Error('Expected region');
    const res = applyHatchFill(store, sketchId, [firstRegion.outer.id], opts, idGen);
    expect(res.ok).toBe(true);
    expect(res.segmentCount).toBe(4);
    expect(store.getHistorySnapshot().undoDepth).toBe(beforeUndoDepth + 1);

    const after = requireSketch(store, sketchId);
    const hatchLayer = after.layers?.find((l) => l.name === 'Hatch');
    expect(hatchLayer).toBeDefined();
    expect(hatchLayer?.intent).toBe('engrave');
    const allLines = Object.values(after.entities).filter((e) => e.kind === 'line');
    expect(allLines).toHaveLength(8);
    const hatchLines = allLines.filter((l) => l.layerId === hatchLayer?.id);
    expect(hatchLines).toHaveLength(4);
    expect(hatchLines.every((l) => !l.construction)).toBe(true);

    expect(store.undo()).toBe('document');
    expect(store.getDocument()).toEqual(beforeDoc);
  });
});
