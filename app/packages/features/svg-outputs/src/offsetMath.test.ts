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
import {
  buildProfileRegions,
  detectSketchProfiles,
  isPointInProfileRegion,
  polygonAreaMm2,
  type ProfileRegion,
} from '@3da/sketch';
import { describe, expect, it } from 'vitest';
import { applyOffsetRegions } from './offsetCommands';
import { formatOffsetSubtitle, offsetProfileRegions } from './offsetMath';
import { OFFSET_MAX_SEGMENTS, type OffsetOptions } from './offsetTypes';

function makeIdGen(): IdGenerator {
  let n = 0;
  return () => {
    n += 1;
    return `of-${String(n)}`;
  };
}

function createTestSketchStore(idGen = makeIdGen()) {
  const doc = createDocument({ idGenerator: idGen });
  const store = createDocumentStore(doc);
  const sketchId = idGen();
  store.dispatch(createSketchCommand({ id: sketchId, name: 'Sketch 1' }));
  return { store, sketchId, idGen };
}

function requireSketch(
  store: ReturnType<typeof createDocumentStore>,
  sketchId: string,
): SketchNode {
  const sk = getSketchNode(store.getDocument(), sketchId);
  if (!sk) throw new Error('Expected sketch');
  return sk;
}

function addPoint(
  store: ReturnType<typeof createDocumentStore>,
  sketchId: string,
  idGen: IdGenerator,
  xMm: number,
  yMm: number,
): string {
  const id = idGen();
  store.dispatch(
    addSketchEntityCommand(sketchId, {
      id,
      kind: 'point',
      xMm,
      yMm,
      construction: false,
    }),
  );
  return id;
}

function addLine(
  store: ReturnType<typeof createDocumentStore>,
  sketchId: string,
  idGen: IdGenerator,
  startPointId: string,
  endPointId: string,
): string {
  const id = idGen();
  store.dispatch(
    addSketchEntityCommand(sketchId, {
      id,
      kind: 'line',
      startPointId,
      endPointId,
      construction: false,
    }),
  );
  return id;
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
  const p0 = addPoint(store, sketchId, idGen, x0, y0);
  const p1 = addPoint(store, sketchId, idGen, x1, y0);
  const p2 = addPoint(store, sketchId, idGen, x1, y1);
  const p3 = addPoint(store, sketchId, idGen, x0, y1);
  const l0 = addLine(store, sketchId, idGen, p0, p1);
  const l1 = addLine(store, sketchId, idGen, p1, p2);
  const l2 = addLine(store, sketchId, idGen, p2, p3);
  const l3 = addLine(store, sketchId, idGen, p3, p0);
  return { pointIds: [p0, p1, p2, p3], lineIds: [l0, l1, l2, l3] };
}

function addCircle(
  store: ReturnType<typeof createDocumentStore>,
  sketchId: string,
  idGen: IdGenerator,
  cx: number,
  cy: number,
  diameterMm: number,
): string {
  const centerId = addPoint(store, sketchId, idGen, cx, cy);
  const circleId = idGen();
  store.dispatch(
    addSketchEntityCommand(sketchId, {
      id: circleId,
      kind: 'circle',
      centerPointId: centerId,
      diameterMm,
      construction: false,
    }),
  );
  return circleId;
}

function loopBbox(loop: readonly Vec2Mm[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of loop) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

function absArea(loop: readonly Vec2Mm[]): number {
  return Math.abs(polygonAreaMm2(loop));
}

function regionContaining(regions: readonly ProfileRegion[], x: number, y: number): ProfileRegion {
  const found = regions.find((r) => isPointInProfileRegion({ x, y }, r));
  if (!found) throw new Error(`Expected region at (${String(x)}, ${String(y)})`);
  return found;
}

describe('offsetMath & offsetCommands', () => {
  it('offsets a 10 mm square Outside with Sharp vs Round corners and Inside by 1 mm', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    addRect(store, sketchId, idGen, 0, 0, 10, 10);
    const sketch = requireSketch(store, sketchId);
    const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);
    expect(regions).toHaveLength(1);
    expect(formatOffsetSubtitle(sketch, [])).toBe('0 regions');
    expect(formatOffsetSubtitle(sketch, regions)).toBe('1 region · Cut');

    const sharp = offsetProfileRegions(sketch, regions, {
      distanceMm: 1,
      side: 'outside',
      corners: 'sharp',
    });
    expect(sharp.isEmpty).toBe(false);
    expect(sharp.loops).toHaveLength(1);
    const sharpBox = loopBbox(sharp.loops[0] ?? []);
    expect(sharpBox.width).toBeCloseTo(12, 3);
    expect(sharpBox.height).toBeCloseTo(12, 3);
    const sharpArea = absArea(sharp.loops[0] ?? []);
    expect(sharpArea).toBeCloseTo(144, 2);

    const round = offsetProfileRegions(sketch, regions, {
      distanceMm: 1,
      side: 'outside',
      corners: 'round',
    });
    expect(round.loops).toHaveLength(1);
    const roundBox = loopBbox(round.loops[0] ?? []);
    expect(roundBox.width).toBeCloseTo(12, 3);
    expect(roundBox.height).toBeCloseTo(12, 3);
    const roundArea = absArea(round.loops[0] ?? []);
    expect(roundArea).toBeLessThan(sharpArea);

    const inside = offsetProfileRegions(sketch, regions, {
      distanceMm: 1,
      side: 'inside',
      corners: 'round',
    });
    expect(inside.loops).toHaveLength(1);
    const insideBox = loopBbox(inside.loops[0] ?? []);
    expect(insideBox.width).toBeCloseTo(8, 3);
    expect(insideBox.height).toBeCloseTo(8, 3);
    expect(absArea(inside.loops[0] ?? [])).toBeCloseTo(64, 2);
  });

  it('grows outer boundary and shrinks round hole radius on Outside, and collapses on Inside > half width', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    addRect(store, sketchId, idGen, 0, 0, 40, 40);
    addCircle(store, sketchId, idGen, 20, 20, 20); // radius 10
    const sketch = requireSketch(store, sketchId);
    const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);
    const holed = regions.find((r) => r.holes.length === 1);
    if (!holed) throw new Error('Expected holed region');

    const outside = offsetProfileRegions(sketch, [holed], {
      distanceMm: 2,
      side: 'outside',
      corners: 'sharp',
    });
    expect(outside.loops).toHaveLength(2);
    const sorted = [...outside.loops].sort((a, b) => absArea(b) - absArea(a));
    const outerBox = loopBbox(sorted[0] ?? []);
    const holeBox = loopBbox(sorted[1] ?? []);
    expect(outerBox.width).toBeCloseTo(44, 3);
    expect(outerBox.height).toBeCloseTo(44, 3);
    // Hole radius shrinks from 10 to 8 (diameter 16).
    expect(holeBox.width).toBeCloseTo(16, 1);
    expect(holeBox.height).toBeCloseTo(16, 1);

    // 10 mm square offset Inside by 6 (> half width 5) collapses to Nothing left.
    const { store: s2, sketchId: sk2Id, idGen: id2 } = createTestSketchStore();
    addRect(s2, sk2Id, id2, 0, 0, 10, 10);
    const sk2 = requireSketch(s2, sk2Id);
    const reg2 = buildProfileRegions(detectSketchProfiles(sk2).profiles);
    const collapsed = offsetProfileRegions(sk2, reg2, {
      distanceMm: 6,
      side: 'inside',
      corners: 'round',
    });
    expect(collapsed.isEmpty).toBe(true);
    expect(collapsed.loops).toHaveLength(0);

    const applied = applyOffsetRegions(
      s2,
      sk2Id,
      reg2.map((r) => r.outer.id),
      { distanceMm: 6, side: 'inside', corners: 'round', original: 'keep', putOn: 'same' },
      id2,
    );
    expect(applied.ok).toBe(false);
    expect(applied.isEmpty).toBe(true);
  });

  it('Original Remove keeps shared boundaries, New layer creates Offset (Cut), and undoes in one step', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    const p00 = addPoint(store, sketchId, idGen, 0, 0);
    const p10 = addPoint(store, sketchId, idGen, 10, 0);
    const p20 = addPoint(store, sketchId, idGen, 20, 0);
    const p01 = addPoint(store, sketchId, idGen, 0, 10);
    const p11 = addPoint(store, sketchId, idGen, 10, 10);
    const p21 = addPoint(store, sketchId, idGen, 20, 10);

    const aBottom = addLine(store, sketchId, idGen, p00, p10);
    const bBottom = addLine(store, sketchId, idGen, p10, p20);
    const aTop = addLine(store, sketchId, idGen, p01, p11);
    const bTop = addLine(store, sketchId, idGen, p11, p21);
    const leftWall = addLine(store, sketchId, idGen, p00, p01);
    const sharedWall = addLine(store, sketchId, idGen, p10, p11);
    const rightWall = addLine(store, sketchId, idGen, p20, p21);

    const sketch = requireSketch(store, sketchId);
    const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);
    expect(regions).toHaveLength(2);
    const regA = regionContaining(regions, 5, 5);

    const beforeDoc = store.getDocument();
    const beforeUndoDepth = store.getHistorySnapshot().undoDepth;

    const opts: OffsetOptions = {
      distanceMm: 1,
      side: 'outside',
      corners: 'sharp',
      original: 'remove',
      putOn: 'new',
    };
    const res = applyOffsetRegions(store, sketchId, [regA.outer.id], opts, idGen);
    expect(res.ok).toBe(true);
    expect(res.loopCount).toBe(1);
    expect(store.getHistorySnapshot().undoDepth).toBe(beforeUndoDepth + 1);

    const after = requireSketch(store, sketchId);
    expect(after.entities[aBottom]).toBeUndefined();
    expect(after.entities[aTop]).toBeUndefined();
    expect(after.entities[leftWall]).toBeUndefined();
    // Shared wall and region B edges stay intact.
    expect(after.entities[sharedWall]).toBeDefined();
    expect(after.entities[bBottom]).toBeDefined();
    expect(after.entities[bTop]).toBeDefined();
    expect(after.entities[rightWall]).toBeDefined();

    const offsetLayer = after.layers?.find((l) => l.name === 'Offset');
    expect(offsetLayer).toBeDefined();
    expect(offsetLayer?.intent).toBe('cut');

    expect(store.undo()).toBe('document');
    expect(store.getDocument()).toEqual(beforeDoc);
  });

  it('enforces the 20,000 segment cap', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    for (let i = 0; i < 12; i += 1) {
      addCircle(store, sketchId, idGen, i * 50000, 0, 40000);
    }
    const sketch = requireSketch(store, sketchId);
    const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);
    const res = offsetProfileRegions(sketch, regions, {
      distanceMm: 1,
      side: 'outside',
      corners: 'round',
    });
    expect(res.exceededCap).toBe(true);
    expect(res.segmentCount).toBeGreaterThan(OFFSET_MAX_SEGMENTS);
  });
});
