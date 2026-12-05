import { EndType, JoinType, inflatePathsD, type PathD } from 'clipper2-ts';
import {
  DEFAULT_LASER_KERF_MM,
  MAX_LASER_KERF_MM,
  MIN_LASER_KERF_MM,
  type Vec2Mm,
} from '@3da/core';
import { cleanClipperLoop, CLIPPER_PRECISION_DIGITS } from './clipperHelpers';
import { flattenArcMm } from './splineFlatten';
import type { MachinePathSegment, PlannedCutPath } from './types';

export const KERF_ARC_TOLERANCE_MM = 0.01;
const KERF_MITER_LIMIT = 2;
const MIN_CIRCLE_RADIUS_MM = 1e-4;
const DUPLICATE_EPS_MM = 1e-6;

/** Clamps laser kerf width (mm) to [0, 2], defaulting invalid values to 0. */
export function clampLaserKerfMm(kerfMm: number | undefined): number {
  if (kerfMm === undefined || !Number.isFinite(kerfMm)) return DEFAULT_LASER_KERF_MM;
  return Math.max(MIN_LASER_KERF_MM, Math.min(MAX_LASER_KERF_MM, kerfMm));
}

function pushUniquePoint(out: Vec2Mm[], pt: Vec2Mm): void {
  const prev = out[out.length - 1];
  if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) <= DUPLICATE_EPS_MM) return;
  out.push(pt);
}

/** Flattens a closed PlannedCutPath into a polygon ring for Clipper2 offsetting. */
export function flattenCutPathRing(
  path: PlannedCutPath,
  toleranceMm = KERF_ARC_TOLERANCE_MM,
): Vec2Mm[] {
  const pts: Vec2Mm[] = [path.startMm];
  let cursor = path.startMm;
  for (const seg of path.segments) {
    if (seg.kind === 'line') {
      pushUniquePoint(pts, seg.endMm);
      cursor = seg.endMm;
    } else if (seg.kind === 'arc') {
      const arcPts = flattenArcMm(
        cursor,
        seg.centerMm,
        seg.radiusMm,
        seg.endMm,
        seg.ccw,
        toleranceMm,
      );
      for (let i = 1; i < arcPts.length; i += 1) {
        const pt = arcPts[i];
        if (pt) pushUniquePoint(pts, pt);
      }
      cursor = seg.endMm;
    }
  }
  while (pts.length >= 2) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (!first || !last || Math.hypot(last.x - first.x, last.y - first.y) > DUPLICATE_EPS_MM) break;
    pts.pop();
  }
  return pts;
}

function loopCentroid(loop: readonly Vec2Mm[]): Vec2Mm {
  const first = loop[0];
  if (!first) return { x: 0, y: 0 };
  let sx = 0;
  let sy = 0;
  for (const pt of loop) {
    sx += pt.x;
    sy += pt.y;
  }
  return { x: sx / loop.length, y: sy / loop.length };
}

function offsetCirclePath(
  path: PlannedCutPath,
  deltaMm: number,
  isHole: boolean,
): { readonly path: PlannedCutPath | null; readonly collapsed: boolean } {
  const seg = path.segments[0];
  if (seg?.kind !== 'circle') return { path, collapsed: false };
  const newRadius = seg.radiusMm + deltaMm;
  if (newRadius <= MIN_CIRCLE_RADIUS_MM) {
    return { path: null, collapsed: isHole };
  }
  const start = { x: seg.centerMm.x + newRadius, y: seg.centerMm.y };
  return {
    path: {
      ...path,
      startMm: start,
      endMm: start,
      segments: [{ kind: 'circle', centerMm: seg.centerMm, radiusMm: newRadius }],
      kerfOffset: true,
    },
    collapsed: false,
  };
}

function buildOffsetLoopPath(
  source: PlannedCutPath,
  loop: readonly Vec2Mm[],
  loopIndex: number,
  loopCount: number,
): PlannedCutPath | null {
  const first = loop[0];
  if (!first || loop.length < 3) return null;
  const segments: MachinePathSegment[] = [];
  for (let i = 1; i < loop.length; i += 1) {
    const pt = loop[i];
    if (pt) segments.push({ kind: 'line', endMm: pt });
  }
  segments.push({ kind: 'line', endMm: first });
  return {
    ...source,
    id: loopCount === 1 ? source.id : `${source.id}-kerf-${String(loopIndex + 1)}`,
    kind: 'closed-loop',
    closed: true,
    startMm: first,
    endMm: first,
    labelPosMm: loopCount === 1 ? source.labelPosMm : loopCentroid(loop),
    segments,
    kerfOffset: true,
  };
}

function offsetClosedLoopPath(
  path: PlannedCutPath,
  deltaMm: number,
  isHole: boolean,
): { readonly paths: readonly PlannedCutPath[]; readonly collapsed: boolean } {
  const ring = flattenCutPathRing(path, KERF_ARC_TOLERANCE_MM);
  if (ring.length < 3) return { paths: [], collapsed: isHole };
  const inputPath: PathD = ring.map((pt) => ({ x: pt.x, y: pt.y }));
  const rawLoops = inflatePathsD(
    [inputPath],
    deltaMm,
    JoinType.Round,
    EndType.Polygon,
    KERF_MITER_LIMIT,
    CLIPPER_PRECISION_DIGITS,
    KERF_ARC_TOLERANCE_MM,
  );
  const cleanedLoops: (readonly Vec2Mm[])[] = [];
  for (const rawLoop of rawLoops) {
    const cleaned = cleanClipperLoop(rawLoop);
    if (cleaned.length >= 3) cleanedLoops.push(cleaned);
  }
  if (cleanedLoops.length === 0) {
    return { paths: [], collapsed: isHole };
  }
  const built: PlannedCutPath[] = [];
  cleanedLoops.forEach((loop, idx) => {
    const next = buildOffsetLoopPath(path, loop, idx, cleanedLoops.length);
    if (next) built.push(next);
  });
  return { paths: built, collapsed: built.length === 0 && isHole };
}

/** Offsets closed laser cut paths by half `kerfMm` toward the waste (even outer, odd hole). */
export function applyLaserKerfToPaths(
  paths: readonly PlannedCutPath[],
  kerfMm: number | undefined,
): { readonly paths: readonly PlannedCutPath[]; readonly collapsedHoleCount: number } {
  const effectiveKerf = clampLaserKerfMm(kerfMm);
  if (effectiveKerf <= 0) {
    return { paths, collapsedHoleCount: 0 };
  }
  const halfKerf = effectiveKerf / 2;
  const out: PlannedCutPath[] = [];
  let collapsedHoleCount = 0;

  for (const path of paths) {
    if (!path.closed) {
      out.push(path);
      continue;
    }
    const isHole = path.nestingDepth % 2 === 1;
    const delta = isHole ? -halfKerf : halfKerf;
    if (path.kind === 'circle') {
      const res = offsetCirclePath(path, delta, isHole);
      if (res.collapsed) collapsedHoleCount += 1;
      if (res.path) out.push(res.path);
      continue;
    }
    const res = offsetClosedLoopPath(path, delta, isHole);
    if (res.collapsed) collapsedHoleCount += 1;
    out.push(...res.paths);
  }

  return { paths: out, collapsedHoleCount };
}
