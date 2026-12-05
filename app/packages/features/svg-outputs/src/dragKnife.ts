import {
  DEFAULT_KNIFE_OFFSET_MM,
  DEFAULT_KNIFE_SWIVEL_DEG,
  MAX_KNIFE_OFFSET_MM,
  MAX_KNIFE_SWIVEL_DEG,
  MIN_KNIFE_OFFSET_MM,
  MIN_KNIFE_SWIVEL_DEG,
  type Vec2Mm,
} from '@3da/core';
import { flattenArcMm, flattenCircleMm } from './splineFlatten';
import type { MachinePathSegment, PlannedCutPath } from './types';

export const DRAG_KNIFE_FLATTEN_TOLERANCE_MM = 0.05;
export const DRAG_KNIFE_SWIVEL_MAX_STEP_DEG = 10;
const DUPLICATE_EPS_MM = 1e-6;

/** Clamps drag-knife blade offset (mm) to [0.05, 2], defaulting to 0.25 mm. */
export function clampKnifeOffsetMm(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return DEFAULT_KNIFE_OFFSET_MM;
  return Math.max(MIN_KNIFE_OFFSET_MM, Math.min(MAX_KNIFE_OFFSET_MM, value));
}

/** Clamps drag-knife swivel threshold (deg) to [5, 90], defaulting to 30°. */
export function clampKnifeSwivelDeg(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return DEFAULT_KNIFE_SWIVEL_DEG;
  return Math.max(MIN_KNIFE_SWIVEL_DEG, Math.min(MAX_KNIFE_SWIVEL_DEG, value));
}

function pushUniquePoint(out: Vec2Mm[], pt: Vec2Mm): void {
  const prev = out[out.length - 1];
  if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) <= DUPLICATE_EPS_MM) return;
  out.push(pt);
}

/** Flattens any PlannedCutPath (lines, arcs, circles) into a polyline at `toleranceMm`. */
export function flattenCutPathPolyline(
  path: PlannedCutPath,
  toleranceMm = DRAG_KNIFE_FLATTEN_TOLERANCE_MM,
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
    } else {
      const cirPts = flattenCircleMm(seg.centerMm, seg.radiusMm, toleranceMm);
      const start = cirPts[0] ?? cursor;
      const out: Vec2Mm[] = [start];
      for (let i = 1; i < cirPts.length; i += 1) {
        const pt = cirPts[i];
        if (pt) pushUniquePoint(out, pt);
      }
      return out;
    }
  }
  return pts;
}

function unitVector(from: Vec2Mm, to: Vec2Mm): Vec2Mm | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len <= DUPLICATE_EPS_MM) return null;
  return { x: dx / len, y: dy / len };
}

function cornerTurnRad(inDir: Vec2Mm, outDir: Vec2Mm): number {
  const dot = Math.max(-1, Math.min(1, inDir.x * outDir.x + inDir.y * outDir.y));
  const cross = inDir.x * outDir.y - inDir.y * outDir.x;
  if (dot < -0.999999 && Math.abs(cross) < 1e-9) return Math.PI;
  return Math.atan2(cross, dot);
}

function buildSwivelArc(
  corner: Vec2Mm,
  inDir: Vec2Mm,
  outDir: Vec2Mm,
  signedTurnRad: number,
  offsetMm: number,
): Vec2Mm[] {
  const startAngle = Math.atan2(inDir.y, inDir.x);
  const absDeg = (Math.abs(signedTurnRad) * 180) / Math.PI;
  const steps = Math.max(1, Math.ceil(absDeg / DRAG_KNIFE_SWIVEL_MAX_STEP_DEG));
  const pts: Vec2Mm[] = [];
  for (let i = 0; i < steps; i += 1) {
    const angle = startAngle + (signedTurnRad * i) / steps;
    pts.push({
      x: corner.x + offsetMm * Math.cos(angle),
      y: corner.y + offsetMm * Math.sin(angle),
    });
  }
  pts.push({
    x: corner.x + offsetMm * outDir.x,
    y: corner.y + offsetMm * outDir.y,
  });
  return pts;
}

function prepareVertices(points: readonly Vec2Mm[], closed: boolean): Vec2Mm[] {
  const clean: Vec2Mm[] = [];
  for (const pt of points) pushUniquePoint(clean, pt);
  if (closed && clean.length >= 2) {
    const first = clean[0];
    const last = clean[clean.length - 1];
    if (first && last && Math.hypot(last.x - first.x, last.y - first.y) <= DUPLICATE_EPS_MM) {
      clean.pop();
    }
  }
  return clean;
}

function processCorner(
  out: Vec2Mm[],
  swivelLoops: Vec2Mm[][],
  corner: Vec2Mm,
  inDir: Vec2Mm,
  outDir: Vec2Mm,
  threshRad: number,
  offsetMm: number,
): void {
  const turn = cornerTurnRad(inDir, outDir);
  if (Math.abs(turn) > threshRad) {
    const arcPts = buildSwivelArc(corner, inDir, outDir, turn, offsetMm);
    out.push(...arcPts);
    swivelLoops.push([corner, ...arcPts]);
  } else {
    out.push(corner);
  }
}

/** Applies drag-knife corner swivels and closed-loop overcut to a flattened polyline. */
export function applyDragKnifeToPolyline(
  points: readonly Vec2Mm[],
  closed: boolean,
  bladeOffsetMm: number,
  swivelAboveDeg: number,
): { readonly pointsMm: readonly Vec2Mm[]; readonly swivelLoops: readonly (readonly Vec2Mm[])[] } {
  const offset = clampKnifeOffsetMm(bladeOffsetMm);
  const threshRad = (clampKnifeSwivelDeg(swivelAboveDeg) * Math.PI) / 180;
  const verts = prepareVertices(points, closed);
  const first = verts[0];
  if (!first || verts.length < 2) return { pointsMm: [], swivelLoops: [] };

  const out: Vec2Mm[] = [first];
  const swivelLoops: Vec2Mm[][] = [];
  const lastCornerIdx = closed ? verts.length - 1 : verts.length - 2;

  for (let i = 1; i <= lastCornerIdx; i += 1) {
    const prev = verts[i - 1];
    const curr = verts[i];
    const next = verts[(i + 1) % verts.length];
    if (!prev || !curr || !next) continue;
    const inDir = unitVector(prev, curr);
    const outDir = unitVector(curr, next);
    if (!inDir || !outDir) {
      out.push(curr);
      continue;
    }
    processCorner(out, swivelLoops, curr, inDir, outDir, threshRad, offset);
  }

  if (!closed) {
    const lastPt = verts[verts.length - 1];
    if (lastPt) out.push(lastPt);
    return { pointsMm: out, swivelLoops };
  }

  const prevLast = verts[verts.length - 1];
  const second = verts[1];
  const firstDir = second ? unitVector(first, second) : null;
  const lastDir = prevLast ? unitVector(prevLast, first) : null;
  if (lastDir && firstDir) {
    processCorner(out, swivelLoops, first, lastDir, firstDir, threshRad, offset);
  } else {
    out.push(first);
  }
  const endPt = out[out.length - 1];
  if (endPt && firstDir) {
    out.push({
      x: endPt.x + offset * firstDir.x,
      y: endPt.y + offset * firstDir.y,
    });
  }
  return { pointsMm: out, swivelLoops };
}

/** Transforms a PlannedCutPath into a drag-knife path with flattened curves and corner swivels. */
export function applyDragKnifeToPath(
  path: PlannedCutPath,
  bladeOffsetMm: number | undefined,
  swivelAboveDeg: number | undefined,
): PlannedCutPath {
  const flat = flattenCutPathPolyline(path, DRAG_KNIFE_FLATTEN_TOLERANCE_MM);
  const res = applyDragKnifeToPolyline(
    flat,
    path.closed,
    clampKnifeOffsetMm(bladeOffsetMm),
    clampKnifeSwivelDeg(swivelAboveDeg),
  );
  const start = res.pointsMm[0];
  const end = res.pointsMm[res.pointsMm.length - 1];
  if (!start || !end || res.pointsMm.length < 2) {
    return { ...path, swivelLoops: [] };
  }
  const segments: MachinePathSegment[] = res.pointsMm
    .slice(1)
    .map((endMm) => ({ kind: 'line' as const, endMm }));
  return {
    ...path,
    startMm: start,
    endMm: end,
    segments,
    swivelLoops: res.swivelLoops,
  };
}

/** Applies drag-knife swivel and overcut compensation to all planned paths. */
export function applyDragKnifeToPaths(
  paths: readonly PlannedCutPath[],
  bladeOffsetMm: number | undefined,
  swivelAboveDeg: number | undefined,
): readonly PlannedCutPath[] {
  return paths.map((path) => applyDragKnifeToPath(path, bladeOffsetMm, swivelAboveDeg));
}
