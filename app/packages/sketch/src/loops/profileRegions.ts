import type { Vec2Mm } from '@3da/core';
import { computeProfileAreaMm2 } from './profileSegments';
import { polygonAreaMm2 } from './thicken';
import type { ClosedProfile } from './types';

export type ProfileRegion = {
  readonly outer: ClosedProfile;
  readonly holes: readonly ClosedProfile[];
  readonly netAreaMm2: number;
  readonly depth: number;
};

type IndexedLoop = {
  readonly index: number;
  readonly profile: ClosedProfile;
  readonly areaMm2: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
};

const BOUNDARY_EPS_MM = 1e-5;
const AREA_EPS_MM2 = 1e-6;

function pointToSegmentDistSq(pt: Vec2Mm, a: Vec2Mm, b: Vec2Mm): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-18) {
    return (pt.x - a.x) ** 2 + (pt.y - a.y) ** 2;
  }
  const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq));
  const px = a.x + t * dx;
  const py = a.y + t * dy;
  return (pt.x - px) ** 2 + (pt.y - py) ** 2;
}

function pointOnPolygonBoundary(
  pt: Vec2Mm,
  poly: readonly Vec2Mm[],
  eps = BOUNDARY_EPS_MM,
): boolean {
  const epsSq = eps * eps;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (a && b && pointToSegmentDistSq(pt, a, b) <= epsSq) {
      return true;
    }
  }
  return false;
}

/** Strict interior point-in-polygon check (returns false on boundary or fewer than 3 vertices). */
export function isPointInPolygonMm(
  pt: Vec2Mm,
  poly: readonly Vec2Mm[],
  eps = BOUNDARY_EPS_MM,
): boolean {
  if (poly.length < 3 || pointOnPolygonBoundary(pt, poly, eps)) {
    return false;
  }
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const a = poly[i];
    const b = poly[j];
    if (!a || !b) {
      continue;
    }
    const crossesY = a.y > pt.y !== b.y > pt.y;
    if (crossesY && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

function cross2d(o: Vec2Mm, a: Vec2Mm, b: Vec2Mm): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function segmentsTouchOrIntersect(
  a1: Vec2Mm,
  a2: Vec2Mm,
  b1: Vec2Mm,
  b2: Vec2Mm,
  eps = BOUNDARY_EPS_MM,
): boolean {
  if (
    Math.max(Math.min(a1.x, a2.x), Math.min(b1.x, b2.x)) >
      Math.min(Math.max(a1.x, a2.x), Math.max(b1.x, b2.x)) + eps ||
    Math.max(Math.min(a1.y, a2.y), Math.min(b1.y, b2.y)) >
      Math.min(Math.max(a1.y, a2.y), Math.max(b1.y, b2.y)) + eps
  ) {
    return false;
  }
  const epsSq = eps * eps;
  if (
    pointToSegmentDistSq(a1, b1, b2) <= epsSq ||
    pointToSegmentDistSq(a2, b1, b2) <= epsSq ||
    pointToSegmentDistSq(b1, a1, a2) <= epsSq ||
    pointToSegmentDistSq(b2, a1, a2) <= epsSq
  ) {
    return true;
  }
  const d1 = cross2d(a1, a2, b1);
  const d2 = cross2d(a1, a2, b2);
  const d3 = cross2d(b1, b2, a1);
  const d4 = cross2d(b1, b2, a2);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function polygonsEdgesTouchOrCross(a: readonly Vec2Mm[], b: readonly Vec2Mm[]): boolean {
  for (let i = 0; i < a.length; i += 1) {
    const a1 = a[i];
    const a2 = a[(i + 1) % a.length];
    if (!a1 || !a2) {
      continue;
    }
    for (let j = 0; j < b.length; j += 1) {
      const b1 = b[j];
      const b2 = b[(j + 1) % b.length];
      if (b1 && b2 && segmentsTouchOrIntersect(a1, a2, b1, b2)) {
        return true;
      }
    }
  }
  return false;
}

function indexLoop(profile: ClosedProfile, index: number): IndexedLoop | null {
  const poly = profile.polygonMm;
  const areaMm2 =
    profile.segmentsMm && profile.segmentsMm.length > 0
      ? computeProfileAreaMm2({ startMm: profile.startMm, segmentsMm: profile.segmentsMm })
      : Math.abs(polygonAreaMm2(poly));
  const first = poly[0];
  if (!first || poly.length < 3 || areaMm2 <= AREA_EPS_MM2) {
    return null;
  }
  let minX = first.x;
  let maxX = first.x;
  let minY = first.y;
  let maxY = first.y;
  for (let i = 1; i < poly.length; i += 1) {
    const pt = poly[i];
    if (!pt) {
      continue;
    }
    minX = Math.min(minX, pt.x);
    maxX = Math.max(maxX, pt.x);
    minY = Math.min(minY, pt.y);
    maxY = Math.max(maxY, pt.y);
  }
  return { index, profile, areaMm2, minX, maxX, minY, maxY };
}

function isLoopStrictlyInside(inner: IndexedLoop, outer: IndexedLoop): boolean {
  if (inner.areaMm2 >= outer.areaMm2 - AREA_EPS_MM2) {
    return false;
  }
  if (
    inner.minX <= outer.minX - BOUNDARY_EPS_MM ||
    inner.maxX >= outer.maxX + BOUNDARY_EPS_MM ||
    inner.minY <= outer.minY - BOUNDARY_EPS_MM ||
    inner.maxY >= outer.maxY + BOUNDARY_EPS_MM
  ) {
    return false;
  }
  const outerPoly = outer.profile.polygonMm;
  const innerPoly = inner.profile.polygonMm;
  if (!innerPoly.every((pt) => isPointInPolygonMm(pt, outerPoly))) {
    return false;
  }
  return !polygonsEdgesTouchOrCross(innerPoly, outerPoly);
}

/**
 * Computes containment depth (`ancestorCount`) and nearest strictly-enclosing parent index for
 * each indexed closed loop without duplicating polygon containment logic.
 */
function analyzeLoopContainment(indexed: readonly IndexedLoop[]): {
  readonly depths: readonly number[];
  readonly parentByIndex: ReadonlyMap<number, number>;
} {
  const depths = new Array<number>(indexed.length).fill(0);
  const parentByIndex = new Map<number, number>();
  for (let i = 0; i < indexed.length; i += 1) {
    const inner = indexed[i];
    if (!inner) continue;
    let ancestorCount = 0;
    let bestParentPos = -1;
    let bestParentArea = Infinity;
    for (let j = 0; j < indexed.length; j += 1) {
      const outer = indexed[j];
      if (!outer || i === j || !isLoopStrictlyInside(inner, outer)) continue;
      ancestorCount += 1;
      if (outer.areaMm2 < bestParentArea) {
        bestParentArea = outer.areaMm2;
        bestParentPos = j;
      }
    }
    depths[i] = ancestorCount;
    if (bestParentPos >= 0) {
      parentByIndex.set(i, bestParentPos);
    }
  }
  return { depths, parentByIndex };
}

function buildRegionsFromIndexed(
  indexed: readonly IndexedLoop[],
  depths: readonly number[],
  parentByIndex: ReadonlyMap<number, number>,
  includeNestedHoles: boolean,
): readonly ProfileRegion[] {
  const holesByOuterIndex = new Map<number, { profile: ClosedProfile; areaMm2: number }[]>();
  for (let i = 0; i < indexed.length; i += 1) {
    const item = indexed[i];
    const depth = depths[i] ?? 0;
    const parentIdx = parentByIndex.get(i);
    if (!item || parentIdx === undefined) continue;
    if (!includeNestedHoles && depth % 2 !== 1) continue;
    const bucket = holesByOuterIndex.get(parentIdx) ?? [];
    bucket.push({ profile: item.profile, areaMm2: item.areaMm2 });
    holesByOuterIndex.set(parentIdx, bucket);
  }

  const regions: ProfileRegion[] = [];
  for (let i = 0; i < indexed.length; i += 1) {
    const item = indexed[i];
    const depth = depths[i] ?? 0;
    if (!item || (!includeNestedHoles && depth % 2 !== 0)) continue;
    const holeEntries = holesByOuterIndex.get(i) ?? [];
    const holesArea = holeEntries.reduce((sum, entry) => sum + entry.areaMm2, 0);
    regions.push({
      outer: item.profile,
      holes: holeEntries.map((entry) => entry.profile),
      netAreaMm2: Math.max(0, item.areaMm2 - holesArea),
      depth,
    });
  }
  return regions;
}

/**
 * Groups closed profiles into outer regions with inner holes using even-odd nesting depth:
 * depth 0 = outer, 1 = hole, 2 = island. Disjoint, touching, and overlapping loops stay separate
 * outer regions. Preserves input order.
 */
export function buildProfileRegions(profiles: readonly ClosedProfile[]): readonly ProfileRegion[] {
  const indexed = profiles
    .map((profile, idx) => indexLoop(profile, idx))
    .filter((item): item is IndexedLoop => item !== null);
  const { depths, parentByIndex } = analyzeLoopContainment(indexed);
  return buildRegionsFromIndexed(indexed, depths, parentByIndex, false);
}

/**
 * Returns every closed loop (outer solids, nested holes, and islands) as its own pickable
 * `ProfileRegion` so Fusion-style region picking can toggle an inner hole independently.
 */
export function buildPickableProfileRegions(
  profiles: readonly ClosedProfile[],
): readonly ProfileRegion[] {
  const indexed = profiles
    .map((profile, idx) => indexLoop(profile, idx))
    .filter((item): item is IndexedLoop => item !== null);
  const { depths, parentByIndex } = analyzeLoopContainment(indexed);
  return buildRegionsFromIndexed(indexed, depths, parentByIndex, true);
}

/** True when a 2D point lies strictly inside the outer loop and outside every hole of a region. */
export function isPointInProfileRegion(pt: Vec2Mm, region: ProfileRegion): boolean {
  if (!isPointInPolygonMm(pt, region.outer.polygonMm)) {
    return false;
  }
  return region.holes.every((hole) => !isPointInPolygonMm(pt, hole.polygonMm));
}

/** Returns the profile region containing `pt`, or null when outside or inside a hole. */
export function findProfileRegionAtPoint(
  pt: Vec2Mm,
  regions: readonly ProfileRegion[],
): ProfileRegion | null {
  const ordered = [...regions].sort((a, b) => b.depth - a.depth);
  for (const region of ordered) {
    if (isPointInProfileRegion(pt, region)) {
      return region;
    }
  }
  return null;
}
