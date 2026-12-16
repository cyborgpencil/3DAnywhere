import type { Vec2Mm } from '@3da/core';

const EPS = 1e-8;

/** Signed 2D area (`> 0` for counter-clockwise loops). */
export function signedArea2D(pts: readonly Vec2Mm[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i] as Vec2Mm;
    const b = pts[(i + 1) % pts.length] as Vec2Mm;
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

/** Dedupes consecutive near-equal points along a closed loop. */
export function cleanClosedLoop(pts: readonly Vec2Mm[]): Vec2Mm[] {
  const out: Vec2Mm[] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > EPS) {
      out.push({ x: p.x, y: p.y });
    }
  }
  while (out.length > 2) {
    const first = out[0] as Vec2Mm;
    const last = out[out.length - 1] as Vec2Mm;
    if (Math.hypot(first.x - last.x, first.y - last.y) <= EPS) out.pop();
    else break;
  }
  return out;
}

function cross2(a: Vec2Mm, b: Vec2Mm, c: Vec2Mm): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function pointInTriangle(p: Vec2Mm, a: Vec2Mm, b: Vec2Mm, c: Vec2Mm): boolean {
  const c1 = cross2(a, b, p);
  const c2 = cross2(b, c, p);
  const c3 = cross2(c, a, p);
  return c1 >= -EPS && c2 >= -EPS && c3 >= -EPS;
}

function findMutuallyVisibleBridge(
  ring: readonly number[],
  verts: readonly Vec2Mm[],
  hx: number,
  hy: number,
): number {
  let bestT = Infinity;
  let candA = 0;
  let candB = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = verts[ring[i] as number] as Vec2Mm;
    const b = verts[ring[(i + 1) % ring.length] as number] as Vec2Mm;
    const crossesY = (a.y <= hy && b.y > hy) || (b.y <= hy && a.y > hy);
    if (!crossesY && Math.abs(a.y - hy) > EPS) continue;
    const dy = b.y - a.y;
    const t = Math.abs(dy) > EPS ? (hy - a.y) / dy : 0;
    const ix = a.x + t * (b.x - a.x);
    if (ix >= hx - EPS && ix - hx < bestT) {
      bestT = ix - hx;
      candA = i;
      candB = (i + 1) % ring.length;
    }
  }
  const va = verts[ring[candA] as number] as Vec2Mm;
  const vb = verts[ring[candB] as number] as Vec2Mm;
  const primary = va.x >= vb.x ? candA : candB;
  const pPrimary = verts[ring[primary] as number] as Vec2Mm;
  const hitPt: Vec2Mm = { x: hx + (Number.isFinite(bestT) ? bestT : 0), y: hy };
  let chosen = primary;
  let bestAngle = -Infinity;
  for (let i = 0; i < ring.length; i += 1) {
    const pv = verts[ring[i] as number] as Vec2Mm;
    if (pv.x < hx - EPS || i === primary) continue;
    const inTri = pointInTriangle(pv, { x: hx, y: hy }, hitPt, pPrimary);
    if (!inTri) continue;
    const dist = Math.hypot(pv.x - hx, pv.y - hy);
    const cos = dist > EPS ? (pv.x - hx) / dist : 1;
    if (cos > bestAngle) {
      bestAngle = cos;
      chosen = i;
    }
  }
  return chosen;
}

function spliceHoleIntoRing(
  ring: number[],
  verts: readonly Vec2Mm[],
  holeIndices: readonly number[],
): void {
  let maxHolePos = 0;
  for (let i = 1; i < holeIndices.length; i += 1) {
    const cur = verts[holeIndices[i] as number] as Vec2Mm;
    const best = verts[holeIndices[maxHolePos] as number] as Vec2Mm;
    if (cur.x > best.x) maxHolePos = i;
  }
  const hPt = verts[holeIndices[maxHolePos] as number] as Vec2Mm;
  const bridgePos = findMutuallyVisibleBridge(ring, verts, hPt.x, hPt.y);
  const bridgeVert = ring[bridgePos] as number;
  const reorderedHole: number[] = [];
  for (let k = 0; k < holeIndices.length; k += 1) {
    reorderedHole.push(holeIndices[(maxHolePos + k) % holeIndices.length] as number);
  }
  reorderedHole.push(holeIndices[maxHolePos] as number);
  ring.splice(bridgePos + 1, 0, ...reorderedHole, bridgeVert);
}

function clipSimpleRing(ringInput: readonly number[], verts: readonly Vec2Mm[]): number[] {
  const ring = [...ringInput];
  const tris: number[] = [];
  let guard = ring.length * ring.length + 16;
  let i = 0;
  while (ring.length > 3 && guard > 0) {
    guard -= 1;
    const n = ring.length;
    const pi = ring[(i - 1 + n) % n] as number;
    const ci = ring[i % n] as number;
    const ni = ring[(i + 1) % n] as number;
    const pa = verts[pi] as Vec2Mm;
    const pb = verts[ci] as Vec2Mm;
    const pc = verts[ni] as Vec2Mm;
    if (cross2(pa, pb, pc) > EPS) {
      let empty = true;
      for (let j = 0; j < n; j += 1) {
        const idx = ring[j] as number;
        if (idx === pi || idx === ci || idx === ni) continue;
        if (pointInTriangle(verts[idx] as Vec2Mm, pa, pb, pc)) {
          empty = false;
          break;
        }
      }
      if (empty) {
        tris.push(pi, ci, ni);
        ring.splice(i % n, 1);
        i = i % ring.length;
        continue;
      }
    }
    i = (i + 1) % n;
  }
  if (ring.length >= 3) {
    for (let k = 1; k + 1 < ring.length; k += 1) {
      tris.push(ring[0] as number, ring[k] as number, ring[k + 1] as number);
    }
  }
  return tris;
}

/**
 * Triangulates a CCW outer polygon with optional CW holes using hole-bridging and ear clipping.
 * Returns normalized loop arrays (outer CCW, holes CW) alongside flat triangle indices referencing
 * `vertices = [ ...outerLoop, ...holes.flat() ]`.
 */
export function triangulatePolygonWithHoles(
  outerRaw: readonly Vec2Mm[],
  holesRaw: readonly (readonly Vec2Mm[])[] = [],
): {
  readonly outerLoop: readonly Vec2Mm[];
  readonly holeLoops: readonly (readonly Vec2Mm[])[];
  readonly vertices: readonly Vec2Mm[];
  readonly triangles: readonly number[];
} {
  const outerCleaned = cleanClosedLoop(outerRaw);
  const outerLoop = signedArea2D(outerCleaned) < 0 ? [...outerCleaned].reverse() : outerCleaned;
  const vertices: Vec2Mm[] = [...outerLoop];
  const ring = outerLoop.map((_, idx) => idx);
  const holeLoops: Vec2Mm[][] = [];
  const indexedHoles: { readonly maxX: number; readonly indices: number[] }[] = [];

  for (const hRaw of holesRaw) {
    const hCleaned = cleanClosedLoop(hRaw);
    if (hCleaned.length < 3) continue;
    const cw = signedArea2D(hCleaned) > 0 ? [...hCleaned].reverse() : hCleaned;
    holeLoops.push(cw);
    const start = vertices.length;
    vertices.push(...cw);
    const indices = cw.map((_, k) => start + k);
    let maxX = -Infinity;
    for (const pt of cw) if (pt.x > maxX) maxX = pt.x;
    indexedHoles.push({ maxX, indices });
  }
  indexedHoles.sort((a, b) => b.maxX - a.maxX);
  for (const hole of indexedHoles) {
    spliceHoleIntoRing(ring, vertices, hole.indices);
  }
  return { outerLoop, holeLoops, vertices, triangles: clipSimpleRing(ring, vertices) };
}
