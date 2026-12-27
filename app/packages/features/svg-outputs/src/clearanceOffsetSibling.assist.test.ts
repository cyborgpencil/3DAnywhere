import { describe, expect, it } from 'vitest';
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
import { offsetProfileRegions } from './offsetMath';

function makeIdGen(): IdGenerator {
  let n = 0;
  return () => {
    n += 1;
    return `co-${String(n)}`;
  };
}

function addRectLoop(
  store: ReturnType<typeof createDocumentStore>,
  sketchId: string,
  idGen: IdGenerator,
  coords: readonly (readonly [number, number])[],
): void {
  const ptIds = coords.map(([xMm, yMm]) => {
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
  });
  for (let i = 0; i < ptIds.length; i += 1) {
    const a = ptIds[i];
    const b = ptIds[(i + 1) % ptIds.length];
    if (!a || !b) continue;
    store.dispatch(
      addSketchEntityCommand(sketchId, {
        id: idGen(),
        kind: 'line',
        startPointId: a,
        endPointId: b,
        construction: false,
      }),
    );
  }
}

function bbox(loop: readonly Vec2Mm[]) {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const p of loop) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { w: maxX - minX, h: maxY - minY };
}

function runRectOffset(clockwise: boolean, side: 'outside' | 'inside', distanceMm: number) {
  const idGen = makeIdGen();
  const store = createDocumentStore(createDocument({ idGenerator: idGen }));
  const sketchId = idGen();
  store.dispatch(createSketchCommand({ id: sketchId, name: clockwise ? 'CW Rect' : 'CCW Rect' }));
  // 4 x 3 mm clip profile centered at origin
  const coords: readonly (readonly [number, number])[] = clockwise
    ? [
        [-2, -1.5],
        [-2, 1.5],
        [2, 1.5],
        [2, -1.5],
      ]
    : [
        [-2, -1.5],
        [2, -1.5],
        [2, 1.5],
        [-2, 1.5],
      ];
  addRectLoop(store, sketchId, idGen, coords);
  const sketch = getSketchNode(store.getDocument(), sketchId) as SketchNode;
  const profiles = detectSketchProfiles(sketch);
  const regions = buildProfileRegions(profiles.profiles);
  return offsetProfileRegions(sketch, regions, { distanceMm, side, corners: 'sharp' });
}

describe('offsetProfileRegions sibling winding normalization', () => {
  it('expands outside +0.20 mm identically for both CW and CCW 4x3 mm profiles', () => {
    const ccw = runRectOffset(false, 'outside', 0.2);
    const cw = runRectOffset(true, 'outside', 0.2);
    expect(ccw.loops).toHaveLength(1);
    expect(cw.loops).toHaveLength(1);
    const bCcw = bbox(ccw.loops[0] ?? []);
    const bCw = bbox(cw.loops[0] ?? []);
    expect(bCcw.w).toBeCloseTo(4.4, 3);
    expect(bCcw.h).toBeCloseTo(3.4, 3);
    expect(bCw.w).toBeCloseTo(4.4, 3);
    expect(bCw.h).toBeCloseTo(3.4, 3);
  });

  it('contracts inside -0.20 mm identically for both CW and CCW 4x3 mm profiles', () => {
    const ccw = runRectOffset(false, 'inside', 0.2);
    const cw = runRectOffset(true, 'inside', 0.2);
    expect(ccw.loops).toHaveLength(1);
    expect(cw.loops).toHaveLength(1);
    const bCcw = bbox(ccw.loops[0] ?? []);
    const bCw = bbox(cw.loops[0] ?? []);
    expect(bCcw.w).toBeCloseTo(3.6, 3);
    expect(bCcw.h).toBeCloseTo(2.6, 3);
    expect(bCw.w).toBeCloseTo(3.6, 3);
    expect(bCw.h).toBeCloseTo(2.6, 3);
  });
});
