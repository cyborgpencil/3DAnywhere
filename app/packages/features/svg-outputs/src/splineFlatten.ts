import type { Vec2Mm } from '@3da/core';

export const DEFAULT_CHORD_TOLERANCE_MM = 0.01;
const MAX_SUBDIV_DEPTH = 14;

/** Evaluates a cubic Bezier curve at parameter `t` in [0, 1]. */
export function evaluateCubicBezier(
  p0: Vec2Mm,
  p1: Vec2Mm,
  p2: Vec2Mm,
  p3: Vec2Mm,
  t: number,
): Vec2Mm {
  const u = 1 - t;
  const uu = u * u;
  const tt = t * t;
  const uuu = uu * u;
  const uut = 3 * uu * t;
  const utt = 3 * u * tt;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + uut * p1.x + utt * p2.x + ttt * p3.x,
    y: uuu * p0.y + uut * p1.y + utt * p2.y + ttt * p3.y,
  };
}

function pointLineDistanceMm(pt: Vec2Mm, a: Vec2Mm, b: Vec2Mm): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len <= 1e-12) return Math.hypot(pt.x - a.x, pt.y - a.y);
  return Math.abs(dx * (a.y - pt.y) - (a.x - pt.x) * dy) / len;
}

function midpoint(a: Vec2Mm, b: Vec2Mm): Vec2Mm {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function subdivideCubic(
  p0: Vec2Mm,
  p1: Vec2Mm,
  p2: Vec2Mm,
  p3: Vec2Mm,
  toleranceMm: number,
  depth: number,
  out: Vec2Mm[],
): void {
  const d1 = pointLineDistanceMm(p1, p0, p3);
  const d2 = pointLineDistanceMm(p2, p0, p3);
  if (depth >= MAX_SUBDIV_DEPTH || (d1 <= toleranceMm && d2 <= toleranceMm)) {
    out.push(p3);
    return;
  }
  const p01 = midpoint(p0, p1);
  const p12 = midpoint(p1, p2);
  const p23 = midpoint(p2, p3);
  const p012 = midpoint(p01, p12);
  const p123 = midpoint(p12, p23);
  const mid = midpoint(p012, p123);
  subdivideCubic(p0, p01, p012, mid, toleranceMm, depth + 1, out);
  subdivideCubic(mid, p123, p23, p3, toleranceMm, depth + 1, out);
}

/** Adaptively flattens one cubic Bezier segment within `toleranceMm` chord deviation. */
export function flattenCubicBezier(
  p0: Vec2Mm,
  p1: Vec2Mm,
  p2: Vec2Mm,
  p3: Vec2Mm,
  toleranceMm = DEFAULT_CHORD_TOLERANCE_MM,
): readonly Vec2Mm[] {
  const tol = Math.max(1e-5, toleranceMm);
  const out: Vec2Mm[] = [p0];
  subdivideCubic(p0, p1, p2, p3, tol, 0, out);
  return out;
}

function catmullRomBezierSpan(
  pm1: Vec2Mm,
  p0: Vec2Mm,
  p1: Vec2Mm,
  p2: Vec2Mm,
): readonly [Vec2Mm, Vec2Mm, Vec2Mm, Vec2Mm] {
  return [
    p0,
    { x: p0.x + (p1.x - pm1.x) / 6, y: p0.y + (p1.y - pm1.y) / 6 },
    { x: p1.x - (p2.x - p0.x) / 6, y: p1.y - (p2.y - p0.y) / 6 },
    p1,
  ];
}

/** Flattens a sketch spline's control points into a polyline within `toleranceMm`. */
export function flattenSplineControlPoints(
  controlPoints: readonly Vec2Mm[],
  toleranceMm = DEFAULT_CHORD_TOLERANCE_MM,
): readonly Vec2Mm[] {
  const first = controlPoints[0];
  const second = controlPoints[1];
  if (!first || !second) return [];
  if (controlPoints.length === 2) return [first, second];
  if (controlPoints.length === 3) {
    const [a, b, c] = controlPoints as readonly [Vec2Mm, Vec2Mm, Vec2Mm];
    const c1 = { x: a.x + (2 / 3) * (b.x - a.x), y: a.y + (2 / 3) * (b.y - a.y) };
    const c2 = { x: c.x + (2 / 3) * (b.x - c.x), y: c.y + (2 / 3) * (b.y - c.y) };
    return flattenCubicBezier(a, c1, c2, c, toleranceMm);
  }
  if (controlPoints.length === 4) {
    const [p0, p1, p2, p3] = controlPoints as readonly [Vec2Mm, Vec2Mm, Vec2Mm, Vec2Mm];
    return flattenCubicBezier(p0, p1, p2, p3, toleranceMm);
  }
  const out: Vec2Mm[] = [first];
  for (let i = 0; i < controlPoints.length - 1; i += 1) {
    const pm1 = controlPoints[Math.max(0, i - 1)];
    const p0 = controlPoints[i];
    const p1 = controlPoints[i + 1];
    const p2 = controlPoints[Math.min(controlPoints.length - 1, i + 2)];
    if (!pm1 || !p0 || !p1 || !p2) continue;
    const [b0, b1, b2, b3] = catmullRomBezierSpan(pm1, p0, p1, p2);
    const span = flattenCubicBezier(b0, b1, b2, b3, toleranceMm);
    out.push(...span.slice(1));
  }
  return out;
}

/** Flattens an arc from `startMm` to `endMm` within `toleranceMm` sagitta error. */
export function flattenArcMm(
  startMm: Vec2Mm,
  centerMm: Vec2Mm,
  radiusMm: number,
  endMm: Vec2Mm,
  ccw: boolean,
  toleranceMm = DEFAULT_CHORD_TOLERANCE_MM,
): readonly Vec2Mm[] {
  if (radiusMm <= 1e-6) return [startMm, endMm];
  const twoPi = Math.PI * 2;
  const norm = (a: number): number => {
    const m = a % twoPi;
    return m < 0 ? m + twoPi : m;
  };
  const aStart = Math.atan2(startMm.y - centerMm.y, startMm.x - centerMm.x);
  const aEnd = Math.atan2(endMm.y - centerMm.y, endMm.x - centerMm.x);
  const rel = ccw ? norm(aEnd - aStart) : norm(aStart - aEnd);
  const sweep = rel < 1e-7 ? twoPi : rel;
  const tol = Math.max(1e-5, Math.min(toleranceMm, radiusMm * 0.5));
  const maxStep = 2 * Math.acos(1 - tol / radiusMm);
  const steps = Math.max(2, Math.ceil(sweep / Math.max(1e-4, maxStep)));
  const signedSweep = ccw ? sweep : -sweep;
  const pts: Vec2Mm[] = [startMm];
  for (let i = 1; i < steps; i += 1) {
    const ang = aStart + (signedSweep * i) / steps;
    pts.push({
      x: centerMm.x + radiusMm * Math.cos(ang),
      y: centerMm.y + radiusMm * Math.sin(ang),
    });
  }
  pts.push(endMm);
  return pts;
}

/** Flattens a full circle starting and ending at `(center.x + radius, center.y)` within `toleranceMm`. */
export function flattenCircleMm(
  centerMm: Vec2Mm,
  radiusMm: number,
  toleranceMm = DEFAULT_CHORD_TOLERANCE_MM,
): readonly Vec2Mm[] {
  const start = { x: centerMm.x + radiusMm, y: centerMm.y };
  if (radiusMm <= 1e-6) return [start];
  const tol = Math.max(1e-5, Math.min(toleranceMm, radiusMm * 0.5));
  const maxStep = 2 * Math.acos(1 - tol / radiusMm);
  const steps = Math.max(8, Math.ceil((Math.PI * 2) / Math.max(1e-4, maxStep)));
  const pts: Vec2Mm[] = [start];
  for (let i = 1; i < steps; i += 1) {
    const ang = (Math.PI * 2 * i) / steps;
    pts.push({
      x: centerMm.x + radiusMm * Math.cos(ang),
      y: centerMm.y + radiusMm * Math.sin(ang),
    });
  }
  pts.push(start);
  return pts;
}
