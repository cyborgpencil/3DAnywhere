import {
  EndType,
  FillRule,
  JoinType,
  areaD,
  differenceD,
  inflatePathsD,
  trimCollinearD,
  unionD,
  type PathsD,
} from 'clipper2-ts';
import type { CamTool, CamToolpathSegment, Vec2Mm, Vec3Mm } from '@3da/core';
import {
  buildZPasses,
  fromPathD,
  offsetRegionPaths,
  orientRing,
  toPathD,
  type Cam25dInput,
} from './cam25dOps';
import type { CamEngineHooks } from './computeEngine';
import { summarizeCamSegments, type CamToolpathResult } from './dropCutter';

const CLIPPER_DIGITS = 4;
const MITER_LIMIT = 2;
const MAX_RINGS = 260;

export type CamChamferParams = {
  readonly cutDepthMm: number;
  readonly radialOffsetMm: number;
  readonly tipRadiusMm: number;
  readonly halfAngleRad: number;
};

/** Computes exact analytic chamfer Z-depth & XY radial offset from tool angle, width, and clearance. */
export function computeChamferGeometry(
  tool: CamTool,
  chamferWidthMm: number,
  clearanceMm: number,
): CamChamferParams {
  const halfAngleRad = ((Math.max(10, Math.min(170, tool.tipAngleDeg ?? 90)) / 2) * Math.PI) / 180;
  const tanHalf = Math.max(0.05, Math.tan(halfAngleRad));
  const tipRadiusMm = tool.kind === 'chamfer' ? Math.min(tool.diameterMm * 0.08, 0.2) : 0;
  const cutDepthMm = clearanceMm + chamferWidthMm / tanHalf;
  const radialOffsetMm = tipRadiusMm + clearanceMm * tanHalf;
  return { cutDepthMm, radialOffsetMm, tipRadiusMm, halfAngleRad };
}

function appendRing(
  segments: CamToolpathSegment[],
  ring: readonly Vec2Mm[],
  z: number,
  safeZ: number,
  cursor: Vec3Mm,
): Vec3Mm {
  const first = ring[0];
  if (!first) return cursor;
  const above: Vec3Mm = { x: first.x, y: first.y, z: safeZ };
  if (Math.hypot(cursor.x - above.x, cursor.y - above.y) > 1e-4) {
    segments.push({ start: cursor, end: above, kind: 'rapid' });
  }
  let prev: Vec3Mm = { x: first.x, y: first.y, z };
  segments.push({ start: above, end: prev, kind: 'plunge' });
  for (let i = 1; i <= ring.length; i += 1) {
    const p = ring[i % ring.length];
    if (!p) continue;
    const next: Vec3Mm = { x: p.x, y: p.y, z };
    segments.push({ start: prev, end: next, kind: 'feed' });
    prev = next;
  }
  const retract: Vec3Mm = { x: prev.x, y: prev.y, z: safeZ };
  segments.push({ start: prev, end: retract, kind: 'rapid' });
  return retract;
}

function collectInwardOffsetRings(region: PathsD, insetStepMm: number): (readonly Vec2Mm[])[] {
  const rings: (readonly Vec2Mm[])[] = [];
  let cur = region;
  for (let iter = 0; iter < MAX_RINGS && cur.length > 0; iter += 1) {
    const levelRings: (readonly Vec2Mm[])[] = [];
    for (const p of cur) {
      if (Math.abs(areaD(p)) < 0.05) continue;
      const ring = fromPathD(trimCollinearD(p, CLIPPER_DIGITS));
      if (ring.length >= 3) levelRings.push(ring);
    }
    if (levelRings.length === 0) break;
    rings.push(...levelRings);
    cur = inflatePathsD(
      cur,
      -insetStepMm,
      JoinType.Round,
      EndType.Polygon,
      MITER_LIMIT,
      CLIPPER_DIGITS,
    );
  }
  return rings;
}

/** Generates constant-engagement Adaptive 2.5D clearing with default 12% optimal load stepover. */
export function generateAdaptive25d(input: Cam25dInput, hooks?: CamEngineHooks): CamToolpathResult {
  const optimalLoadPct = Math.max(2, Math.min(80, input.optimalLoadPct ?? 12));
  const optimalLoadMm = Math.max(0.08, input.tool.diameterMm * (optimalLoadPct / 100));
  const rTool = Math.max(0.15, input.tool.diameterMm / 2 + (input.stockToLeaveMm ?? 0));
  const topZ = input.startZMm ?? input.stock.max.z;
  const bottomZ = topZ - Math.max(0.1, input.cutDepthMm);
  const zPasses = buildZPasses(topZ, bottomZ, input.stepdownMm);
  const safeZ = input.stock.max.z + 5;
  const segments: CamToolpathSegment[] = [];
  let pos: Vec3Mm = { x: 0, y: 0, z: safeZ };

  for (let rIdx = 0; rIdx < input.loops.regions.length; rIdx += 1) {
    if (hooks?.isCancelled()) break;
    hooks?.onProgress(rIdx + 1, Math.max(1, input.loops.regions.length));
    const grp = input.loops.regions[rIdx];
    if (!grp) continue;
    const norm = unionD(
      [
        toPathD(orientRing(grp.outer, true)),
        ...grp.islands.map((isl) => toPathD(orientRing(isl, false))),
      ],
      FillRule.EvenOdd,
      CLIPPER_DIGITS,
    );
    const startBoundary = inflatePathsD(
      norm,
      -rTool,
      JoinType.Round,
      EndType.Polygon,
      MITER_LIMIT,
      CLIPPER_DIGITS,
    );
    // Walk inside-out so adaptive clearing widens smoothly from center toward walls.
    const rings = collectInwardOffsetRings(startBoundary, optimalLoadMm).reverse();
    for (const z of zPasses) {
      for (const ring of rings) {
        const directed = orientRing(ring, input.climb ?? true);
        pos = appendRing(segments, directed, z, safeZ, pos);
      }
    }
  }
  return summarizeCamSegments(segments, input.tool.feedMmMin, zPasses.length);
}

/** Generates Rest 2.5D corner/uncut clearing from morphological opening against restPriorToolDiaMm. */
export function generateRest25d(input: Cam25dInput, hooks?: CamEngineHooks): CamToolpathResult {
  const priorDia = Math.max(input.tool.diameterMm * 1.1, input.restPriorToolDiaMm ?? 6);
  const priorR = priorDia / 2;
  const leave = Math.max(0, input.stockToLeaveMm ?? 0);
  const curR = Math.max(0.1, input.tool.diameterMm / 2 + leave);
  const stepover = Math.max(0.1, Math.min(input.tool.diameterMm * 0.75, input.stepoverMm));
  const topZ = input.startZMm ?? input.stock.max.z;
  const bottomZ = topZ - Math.max(0.1, input.cutDepthMm);
  const zPasses = buildZPasses(topZ, bottomZ, input.stepdownMm);
  const safeZ = input.stock.max.z + 5;
  const segments: CamToolpathSegment[] = [];
  let pos: Vec3Mm = { x: 0, y: 0, z: safeZ };

  for (let rIdx = 0; rIdx < input.loops.regions.length; rIdx += 1) {
    if (hooks?.isCancelled()) break;
    hooks?.onProgress(rIdx + 1, Math.max(1, input.loops.regions.length));
    const grp = input.loops.regions[rIdx];
    if (!grp) continue;
    const region = unionD(
      [
        toPathD(orientRing(grp.outer, true)),
        ...grp.islands.map((isl) => toPathD(orientRing(isl, false))),
      ],
      FillRule.EvenOdd,
      CLIPPER_DIGITS,
    );
    const priorCenters = inflatePathsD(
      region,
      -(priorR + leave),
      JoinType.Round,
      EndType.Polygon,
      MITER_LIMIT,
      CLIPPER_DIGITS,
    );
    const clearedByPrior =
      priorCenters.length > 0
        ? inflatePathsD(
            priorCenters,
            priorR,
            JoinType.Round,
            EndType.Polygon,
            MITER_LIMIT,
            CLIPPER_DIGITS,
          )
        : [];
    const validToolCenters = inflatePathsD(
      region,
      -curR,
      JoinType.Round,
      EndType.Polygon,
      MITER_LIMIT,
      CLIPPER_DIGITS,
    );
    const alreadyClearedCenters =
      clearedByPrior.length > 0
        ? inflatePathsD(
            clearedByPrior,
            -curR,
            JoinType.Round,
            EndType.Polygon,
            MITER_LIMIT,
            CLIPPER_DIGITS,
          )
        : [];
    const restCenters = differenceD(
      validToolCenters,
      alreadyClearedCenters,
      FillRule.NonZero,
      CLIPPER_DIGITS,
    );
    const rings = collectInwardOffsetRings(restCenters, stepover);
    for (const z of zPasses) {
      for (const ring of rings) {
        pos = appendRing(segments, orientRing(ring, input.climb ?? true), z, safeZ, pos);
      }
    }
  }
  return summarizeCamSegments(segments, input.tool.feedMmMin, zPasses.length);
}

/** Generates Chamfer 2.5D edge break passes using tip clearance & chamfer width depth math. */
export function generateChamfer25d(input: Cam25dInput, hooks?: CamEngineHooks): CamToolpathResult {
  const widthMm = Math.max(0.05, input.chamferWidthMm ?? 0.5);
  const clearanceMm = Math.max(0, input.chamferBottomClearanceMm ?? 0.2);
  const geom = computeChamferGeometry(input.tool, widthMm, clearanceMm);
  const side = input.side ?? 'outside';
  const delta =
    side === 'outside' ? geom.radialOffsetMm : side === 'inside' ? -geom.radialOffsetMm : 0;
  const topZ = input.startZMm ?? input.stock.max.z;
  const cutZ = Number((topZ - geom.cutDepthMm).toFixed(4));
  const safeZ = input.stock.max.z + 5;
  const segments: CamToolpathSegment[] = [];
  let pos: Vec3Mm = { x: 0, y: 0, z: safeZ };

  for (let rIdx = 0; rIdx < input.loops.regions.length; rIdx += 1) {
    if (hooks?.isCancelled()) break;
    hooks?.onProgress(rIdx + 1, Math.max(1, input.loops.regions.length));
    const grp = input.loops.regions[rIdx];
    if (!grp) continue;
    const res = offsetRegionPaths(grp, delta);
    const loops = side === 'inside' ? [...res.outerLoops, ...res.holeLoops] : res.outerLoops;
    for (const loop of loops) {
      pos = appendRing(segments, orientRing(loop, input.climb ?? true), cutZ, safeZ, pos);
    }
  }
  return summarizeCamSegments(segments, input.tool.feedMmMin, 1);
}
