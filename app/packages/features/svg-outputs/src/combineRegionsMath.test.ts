import {
  addSketchEntityCommand,
  addSketchLayerCommand,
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
import { applyCombineRegions } from './combineRegionsCommands';
import {
  combineProfileRegions,
  computeRegionBadgeAnchorMm,
  formatCombineRegionsSubtitle,
} from './combineRegionsMath';
import { COMBINE_MAX_SEGMENTS, type CombineRegionsOptions } from './combineRegionsTypes';

function makeIdGen(): IdGenerator {
  let n = 0;
  return () => {
    n += 1;
    return `cr-${String(n)}`;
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
  layerId?: string,
): string {
  const id = idGen();
  store.dispatch(
    addSketchEntityCommand(sketchId, {
      id,
      kind: 'point',
      xMm,
      yMm,
      construction: false,
      ...(layerId ? { layerId } : {}),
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
  layerId?: string,
): string {
  const id = idGen();
  store.dispatch(
    addSketchEntityCommand(sketchId, {
      id,
      kind: 'line',
      startPointId,
      endPointId,
      construction: false,
      ...(layerId ? { layerId } : {}),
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
  layerId?: string,
) {
  const p0 = addPoint(store, sketchId, idGen, x0, y0, layerId);
  const p1 = addPoint(store, sketchId, idGen, x1, y0, layerId);
  const p2 = addPoint(store, sketchId, idGen, x1, y1, layerId);
  const p3 = addPoint(store, sketchId, idGen, x0, y1, layerId);
  const l0 = addLine(store, sketchId, idGen, p0, p1, layerId);
  const l1 = addLine(store, sketchId, idGen, p1, p2, layerId);
  const l2 = addLine(store, sketchId, idGen, p2, p3, layerId);
  const l3 = addLine(store, sketchId, idGen, p3, p0, layerId);
  return { pointIds: [p0, p1, p2, p3], lineIds: [l0, l1, l2, l3] };
}

function addCircle(
  store: ReturnType<typeof createDocumentStore>,
  sketchId: string,
  idGen: IdGenerator,
  cx: number,
  cy: number,
  diameterMm: number,
  layerId?: string,
): string {
  const centerId = addPoint(store, sketchId, idGen, cx, cy, layerId);
  const circleId = idGen();
  store.dispatch(
    addSketchEntityCommand(sketchId, {
      id: circleId,
      kind: 'circle',
      centerPointId: centerId,
      diameterMm,
      construction: false,
      ...(layerId ? { layerId } : {}),
    }),
  );
  return circleId;
}

function absArea(loop: readonly Vec2Mm[]): number {
  return Math.abs(polygonAreaMm2(loop));
}

function regionContaining(regions: readonly ProfileRegion[], x: number, y: number): ProfileRegion {
  const found = regions.find((r) => isPointInProfileRegion({ x, y }, r));
  if (!found) throw new Error(`Expected region at (${String(x)}, ${String(y)})`);
  return found;
}

describe('combineRegionsMath & combineRegionsCommands', () => {
  it('unions two overlapping squares into one loop of the combined area', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    addRect(store, sketchId, idGen, 0, 0, 10, 10);
    addRect(store, sketchId, idGen, 5, 0, 15, 10);
    const sketch = requireSketch(store, sketchId);
    const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);
    expect(regions).toHaveLength(2);

    const res = combineProfileRegions(sketch, regions, 'union');
    expect(res.exceededCap).toBe(false);
    expect(res.isEmpty).toBe(false);
    expect(res.loops).toHaveLength(1);
    expect(res.loops[0]).toHaveLength(4);
    expect(absArea(res.loops[0] ?? [])).toBeCloseTo(150, 2);
  });

  it('subtracts every later region from the first picked region in pick order', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    addRect(store, sketchId, idGen, 0, 0, 20, 10); // R1: area 200
    addRect(store, sketchId, idGen, 15, 2, 25, 8); // R2: area 60, overlaps R1 by 5 x 6 = 30
    addRect(store, sketchId, idGen, -5, 4, 3, 12); // R3: area 128, overlaps R1 by 3 x 6 = 18
    const sketch = requireSketch(store, sketchId);
    const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);
    expect(regions).toHaveLength(3);
    const r1 = regionContaining(regions, 2, 2);
    const r2 = regionContaining(regions, 22, 5);
    const r3 = regionContaining(regions, -3, 8);

    const subTwo = combineProfileRegions(sketch, [r1, r2], 'subtract');
    expect(subTwo.loops).toHaveLength(1);
    expect(absArea(subTwo.loops[0] ?? [])).toBeCloseTo(170, 2);

    const subThree = combineProfileRegions(sketch, [r1, r2, r3], 'subtract');
    expect(subThree.loops).toHaveLength(1);
    expect(absArea(subThree.loops[0] ?? [])).toBeCloseTo(152, 2);

    // Pick order matters: R2 - R1 keeps the part of R2 outside R1 (60 - 30).
    const reversed = combineProfileRegions(sketch, [r2, r1], 'subtract');
    expect(reversed.loops).toHaveLength(1);
    expect(absArea(reversed.loops[0] ?? [])).toBeCloseTo(30, 2);
  });

  it('intersects multiple overlapping regions to keep only the area common to all', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    addRect(store, sketchId, idGen, 0, 0, 10, 10);
    addRect(store, sketchId, idGen, 4, 0, 14, 10);
    addRect(store, sketchId, idGen, 6, 2, 12, 12);
    const sketch = requireSketch(store, sketchId);
    const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);
    expect(regions).toHaveLength(3);

    const res = combineProfileRegions(sketch, regions, 'intersect');
    expect(res.isEmpty).toBe(false);
    expect(res.loops).toHaveLength(1);
    // Common x: [6, 10] (width 4), common y: [2, 10] (height 8) => area 32.
    expect(absArea(res.loops[0] ?? [])).toBeCloseTo(32, 2);
  });

  it('reports empty result for disjoint intersect and blocks apply', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    addRect(store, sketchId, idGen, 0, 0, 10, 10);
    addRect(store, sketchId, idGen, 20, 0, 30, 10);
    const sketch = requireSketch(store, sketchId);
    const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);

    const res = combineProfileRegions(sketch, regions, 'intersect');
    expect(res.isEmpty).toBe(true);
    expect(res.loops).toHaveLength(0);

    const applied = applyCombineRegions(
      store,
      sketchId,
      regions.map((r) => r.outer.id),
      { operation: 'intersect', original: 'keep', putOn: 'same' },
      idGen,
    );
    expect(applied.ok).toBe(false);
    expect(applied.isEmpty).toBe(true);
  });

  it('keeps an inner hole when unioning a holed region with a disjoint square and places badge outside hole', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    addRect(store, sketchId, idGen, 0, 0, 20, 20); // outer 400
    addRect(store, sketchId, idGen, 5, 5, 15, 15); // hole 100
    addRect(store, sketchId, idGen, 30, 0, 40, 10); // disjoint 100
    const sketch = requireSketch(store, sketchId);
    const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);
    expect(regions).toHaveLength(2);

    const holed = regions.find((r) => r.holes.length === 1);
    const disjoint = regions.find((r) => r.holes.length === 0);
    if (!holed || !disjoint) throw new Error('Expected holed and disjoint regions');

    const badgeAnchor = computeRegionBadgeAnchorMm(sketch, holed);
    expect(isPointInProfileRegion(badgeAnchor, holed)).toBe(true);

    const res = combineProfileRegions(sketch, [holed, disjoint], 'union');
    expect(res.exceededCap).toBe(false);
    expect(res.loops).toHaveLength(3);
    const areas = res.loops.map(absArea).sort((a, b) => b - a);
    expect(areas[0]).toBeCloseTo(400, 1);
    expect(areas[1]).toBeCloseTo(100, 1);
    expect(areas[2]).toBeCloseTo(100, 1);
  });

  it('enforces the 20,000 segment cap and blocks apply when exceeded', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    addCircle(store, sketchId, idGen, 0, 0, 40000);
    addCircle(store, sketchId, idGen, 50000, 0, 40000);
    const sketch = requireSketch(store, sketchId);
    const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);
    expect(regions).toHaveLength(2);

    // Flattening two Ø40000 circles at 0.01 mm is several thousand segments, so test cap enforcement at COMBINE_MAX_SEGMENTS
    // and with additional large circles to exceed 20,000 segments.
    const smallCap = combineProfileRegions(sketch, regions, 'union', 100);
    expect(smallCap.exceededCap).toBe(true);
    expect(smallCap.loops).toHaveLength(0);

    for (let i = 2; i < 12; i += 1) {
      addCircle(store, sketchId, idGen, i * 50000, 0, 40000);
    }
    const bigSketch = requireSketch(store, sketchId);
    const bigRegions = buildProfileRegions(detectSketchProfiles(bigSketch).profiles);
    const bigRes = combineProfileRegions(bigSketch, bigRegions, 'union');
    expect(bigRes.exceededCap).toBe(true);
    expect(bigRes.segmentCount).toBeGreaterThan(COMBINE_MAX_SEGMENTS);

    const applied = applyCombineRegions(
      store,
      sketchId,
      bigRegions.map((r) => r.outer.id),
      { operation: 'union', original: 'keep', putOn: 'same' },
      idGen,
    );
    expect(applied.ok).toBe(false);
    expect(applied.exceededCap).toBe(true);
  });

  it('Original Remove deletes only unshared boundaries and keeps edges shared with unpicked regions', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    // Three adjacent 10x10 squares A [0..10], B [10..20], C [20..30] sharing walls x=10 and x=20.
    const p00 = addPoint(store, sketchId, idGen, 0, 0);
    const p10 = addPoint(store, sketchId, idGen, 10, 0);
    const p20 = addPoint(store, sketchId, idGen, 20, 0);
    const p30 = addPoint(store, sketchId, idGen, 30, 0);
    const p01 = addPoint(store, sketchId, idGen, 0, 10);
    const p11 = addPoint(store, sketchId, idGen, 10, 10);
    const p21 = addPoint(store, sketchId, idGen, 20, 10);
    const p31 = addPoint(store, sketchId, idGen, 30, 10);

    const aBottom = addLine(store, sketchId, idGen, p00, p10);
    const bBottom = addLine(store, sketchId, idGen, p10, p20);
    const cBottom = addLine(store, sketchId, idGen, p20, p30);
    const aTop = addLine(store, sketchId, idGen, p01, p11);
    const bTop = addLine(store, sketchId, idGen, p11, p21);
    const cTop = addLine(store, sketchId, idGen, p21, p31);
    const leftWall = addLine(store, sketchId, idGen, p00, p01);
    const wallAB = addLine(store, sketchId, idGen, p10, p11);
    const wallBC = addLine(store, sketchId, idGen, p20, p21);
    const rightWall = addLine(store, sketchId, idGen, p30, p31);

    const sketch = requireSketch(store, sketchId);
    const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);
    expect(regions).toHaveLength(3);
    const regA = regionContaining(regions, 5, 5);
    const regB = regionContaining(regions, 15, 5);

    const beforeDoc = store.getDocument();
    const beforeUndoDepth = store.getHistorySnapshot().undoDepth;

    const opts: CombineRegionsOptions = {
      operation: 'union',
      original: 'remove',
      putOn: 'new',
    };
    const res = applyCombineRegions(store, sketchId, [regA.outer.id, regB.outer.id], opts, idGen);
    expect(res.ok).toBe(true);
    expect(res.loopCount).toBe(1);
    expect(store.getHistorySnapshot().undoDepth).toBe(beforeUndoDepth + 1);

    const after = requireSketch(store, sketchId);
    // A and B unshared edges + wallAB are removed.
    expect(after.entities[aBottom]).toBeUndefined();
    expect(after.entities[bBottom]).toBeUndefined();
    expect(after.entities[aTop]).toBeUndefined();
    expect(after.entities[bTop]).toBeUndefined();
    expect(after.entities[leftWall]).toBeUndefined();
    expect(after.entities[wallAB]).toBeUndefined();
    // C's edges including shared wallBC are kept!
    expect(after.entities[wallBC]).toBeDefined();
    expect(after.entities[cBottom]).toBeDefined();
    expect(after.entities[cTop]).toBeDefined();
    expect(after.entities[rightWall]).toBeDefined();
    expect(after.entities[p20]).toBeDefined();
    expect(after.entities[p21]).toBeDefined();

    // Put on New layer creates Combined with intent Cut.
    const combinedLayer = after.layers?.find((l) => l.name === 'Combined');
    expect(combinedLayer).toBeDefined();
    expect(combinedLayer?.intent).toBe('cut');

    const addedLines = Object.values(after.entities).filter(
      (e) => e.kind === 'line' && e.layerId === combinedLayer?.id,
    );
    expect(addedLines).toHaveLength(4);
    expect(addedLines.every((l) => !l.construction)).toBe(true);

    // Single undo step restores the exact prior document.
    expect(store.undo()).toBe('document');
    expect(store.getDocument()).toEqual(beforeDoc);
  });

  it('formats subtitle with first picked region layer and updates order when unpicking', () => {
    const { store, sketchId, idGen } = createTestSketchStore();
    const engraveId = idGen();
    store.dispatch(
      addSketchLayerCommand(
        sketchId,
        { id: engraveId, name: 'Engrave', color: '#ff8a3d', intent: 'engrave' },
        false,
      ),
    );
    const defaultLayerId = requireSketch(store, sketchId).layers?.[0]?.id;
    addRect(store, sketchId, idGen, 0, 0, 10, 10, defaultLayerId); // Cut
    addRect(store, sketchId, idGen, 5, 0, 15, 10, engraveId); // Engrave

    const sketch = requireSketch(store, sketchId);
    const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);
    const cutReg = regionContaining(regions, 2, 5);
    const engraveReg = regionContaining(regions, 12, 5);

    expect(formatCombineRegionsSubtitle(sketch, [])).toBe('0 regions');
    expect(formatCombineRegionsSubtitle(sketch, [cutReg])).toBe('1 region');
    expect(formatCombineRegionsSubtitle(sketch, [cutReg, engraveReg])).toBe('2 regions · Cut');
    expect(formatCombineRegionsSubtitle(sketch, [engraveReg, cutReg])).toBe('2 regions · Engrave');

    // Simulating unpick of first region leaves [engraveReg] as index 0 (badge 1), then re-picking cutReg puts it at badge 2.
    const afterUnpick = [cutReg, engraveReg].filter((r) => r.outer.id !== cutReg.outer.id);
    expect(afterUnpick.map((r) => r.outer.id)).toEqual([engraveReg.outer.id]);
    const afterRepick = [...afterUnpick, cutReg];
    expect(formatCombineRegionsSubtitle(sketch, afterRepick)).toBe('2 regions · Engrave');
  });
});
