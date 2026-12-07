import type { NodeId, SplineCurveMode, Vec2Mm } from '@3da/core';
import { distanceMm, roundCoordMm } from './primitives';

export type { SplineCurveMode };

export type SplineSampleOptions = {
  readonly closed?: boolean | undefined;
  readonly mode?: SplineCurveMode | undefined;
  readonly segmentsPerSpan?: number | undefined;
};

export type SplineTangentHandles = {
  readonly inHandleMm: Vec2Mm;
  readonly outHandleMm: Vec2Mm;
};

export type SplineCurvatureCombTooth = {
  readonly startMm: Vec2Mm;
  readonly endMm: Vec2Mm;
};

const CLOSE_TOL_MM = 1e-4;
const DEFAULT_SEGMENTS_PER_SPAN = 12;

/** True when a control point list closes back to its first point. */
export function isSplineClosedPoints(points: readonly Vec2Mm[]): boolean {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last || points.length < 4) return false;
  return distanceMm(first, last) <= CLOSE_TOL_MM;
}

/** True when `controlPointIds` closes back onto the initial point ID. */
export function isSplineEntityClosed(controlPointIds: readonly NodeId[]): boolean {
  if (controlPointIds.length < 4) return false;
  return (
    controlPointIds[0] !== undefined &&
    controlPointIds[0] === controlPointIds[controlPointIds.length - 1]
  );
}

function evalCubicBezier(p0: Vec2Mm, c1: Vec2Mm, c2: Vec2Mm, p1: Vec2Mm, t: number): Vec2Mm {
  const u = 1 - t;
  const u2 = u * u;
  const t2 = t * t;
  return {
    x: roundCoordMm(u2 * u * p0.x + 3 * u2 * t * c1.x + 3 * u * t2 * c2.x + t2 * t * p1.x),
    y: roundCoordMm(u2 * u * p0.y + 3 * u2 * t * c1.y + 3 * u * t2 * c2.y + t2 * t * p1.y),
  };
}

function sampleCatmullSpan(
  p0: Vec2Mm,
  p1: Vec2Mm,
  p2: Vec2Mm,
  p3: Vec2Mm,
  steps: number,
  out: Vec2Mm[],
): void {
  const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
  const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
  for (let s = 1; s < steps; s += 1) {
    out.push(evalCubicBezier(p1, c1, c2, p2, s / steps));
  }
  out.push({ x: roundCoordMm(p2.x), y: roundCoordMm(p2.y) });
}

function evalUniformCubicBSpline(a: Vec2Mm, b: Vec2Mm, c: Vec2Mm, d: Vec2Mm, t: number): Vec2Mm {
  const t2 = t * t;
  const t3 = t2 * t;
  const u = 1 - t;
  const b0 = (u * u * u) / 6;
  const b1 = (3 * t3 - 6 * t2 + 4) / 6;
  const b2 = (-3 * t3 + 3 * t2 + 3 * t + 1) / 6;
  const b3 = t3 / 6;
  return {
    x: roundCoordMm(b0 * a.x + b1 * b.x + b2 * c.x + b3 * d.x),
    y: roundCoordMm(b0 * a.y + b1 * b.y + b2 * c.y + b3 * d.y),
  };
}

function sampleThroughSpline(pts: readonly Vec2Mm[], closed: boolean, steps: number): Vec2Mm[] {
  const n = pts.length;
  const first = pts[0];
  if (!first) return [];
  const out: Vec2Mm[] = [{ x: roundCoordMm(first.x), y: roundCoordMm(first.y) }];
  const spanCount = closed ? n : n - 1;
  for (let i = 0; i < spanCount; i += 1) {
    const idx = (k: number) => (closed ? ((k % n) + n) % n : Math.max(0, Math.min(n - 1, k)));
    const p0 = pts[idx(i - 1)];
    const p1 = pts[idx(i)];
    const p2 = pts[idx(i + 1)];
    const p3 = pts[idx(i + 2)];
    if (p0 && p1 && p2 && p3) sampleCatmullSpan(p0, p1, p2, p3, steps, out);
  }
  return out;
}

function sampleControlSpline(pts: readonly Vec2Mm[], closed: boolean, steps: number): Vec2Mm[] {
  const n = pts.length;
  const first = pts[0];
  const last = pts[n - 1];
  if (!first || !last) return [];
  if (closed) {
    const out: Vec2Mm[] = [];
    for (let i = 0; i < n; i += 1) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const c = pts[(i + 2) % n];
      const d = pts[(i + 3) % n];
      if (!a || !b || !c || !d) continue;
      for (let s = i === 0 ? 0 : 1; s <= steps; s += 1) {
        out.push(evalUniformCubicBSpline(a, b, c, d, s / steps));
      }
    }
    return out;
  }

  // Clamp endpoints with triple multiplicity so open control splines touch first and last points.
  const padded = [first, first, ...pts, last, last];
  const out: Vec2Mm[] = [{ x: roundCoordMm(first.x), y: roundCoordMm(first.y) }];
  const spanCount = padded.length - 3;
  for (let i = 0; i < spanCount; i += 1) {
    const a = padded[i];
    const b = padded[i + 1];
    const c = padded[i + 2];
    const d = padded[i + 3];
    if (!a || !b || !c || !d) continue;
    for (let s = 1; s <= steps; s += 1) {
      out.push(evalUniformCubicBSpline(a, b, c, d, s / steps));
    }
  }
  return out;
}

/** Evaluates a smooth polyline for a sketch spline (`through` Catmull-Rom or `control` B-spline). */
export function sampleSplinePoints(
  controlPointsMm: readonly Vec2Mm[],
  options: SplineSampleOptions = {},
): readonly Vec2Mm[] {
  const hasRepeatedClosure = isSplineClosedPoints(controlPointsMm);
  const pts = hasRepeatedClosure ? controlPointsMm.slice(0, -1) : controlPointsMm;
  const closed = (options.closed === true || hasRepeatedClosure) && pts.length >= 3;
  const mode: SplineCurveMode = options.mode ?? 'through';
  const steps = Math.max(2, options.segmentsPerSpan ?? DEFAULT_SEGMENTS_PER_SPAN);

  if (pts.length === 0) return [];
  if (pts.length === 1) return [pts[0] ?? { x: 0, y: 0 }];
  if (pts.length === 2) {
    const a = pts[0];
    const b = pts[1];
    return a && b ? [a, b] : [];
  }
  return mode === 'control'
    ? sampleControlSpline(pts, closed, steps)
    : sampleThroughSpline(pts, closed, steps);
}

/** Computes symmetric tangent handle endpoints around `controlPointsMm[index]`. */
export function computeSplineTangentHandles(
  controlPointsMm: readonly Vec2Mm[],
  index: number,
  closed: boolean,
): SplineTangentHandles | null {
  const n = controlPointsMm.length;
  if (n < 2 || index < 0 || index >= n) return null;
  const cur = controlPointsMm[index];
  if (!cur) return null;
  const prev =
    index > 0
      ? controlPointsMm[index - 1]
      : closed
        ? controlPointsMm[n - 1]
        : controlPointsMm[index];
  const next =
    index + 1 < n
      ? controlPointsMm[index + 1]
      : closed
        ? controlPointsMm[0]
        : controlPointsMm[index];
  if (!prev || !next) return null;
  const vx = ((next.x - prev.x) / 6) * 1.4;
  const vy = ((next.y - prev.y) / 6) * 1.4;
  if (Math.hypot(vx, vy) <= 1e-4) return null;
  return {
    outHandleMm: { x: roundCoordMm(cur.x + vx), y: roundCoordMm(cur.y + vy) },
    inHandleMm: { x: roundCoordMm(cur.x - vx), y: roundCoordMm(cur.y - vy) },
  };
}

/** Computes curvature comb normal segments along a sampled spline polyline. */
export function computeSplineCurvatureComb(
  sampledPointsMm: readonly Vec2Mm[],
  scaleMm = 60,
): readonly SplineCurvatureCombTooth[] {
  const out: SplineCurvatureCombTooth[] = [];
  for (let i = 1; i + 1 < sampledPointsMm.length; i += 2) {
    const a = sampledPointsMm[i - 1];
    const b = sampledPointsMm[i];
    const c = sampledPointsMm[i + 1];
    if (!a || !b || !c) continue;
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const bcx = c.x - b.x;
    const bcy = c.y - b.y;
    const d1 = Math.hypot(abx, aby);
    const d2 = Math.hypot(bcx, bcy);
    const chord = Math.hypot(c.x - a.x, c.y - a.y);
    if (d1 <= 1e-5 || d2 <= 1e-5 || chord <= 1e-5) continue;
    const signedArea2 = abx * bcy - aby * bcx;
    const kappa = (2 * signedArea2) / (d1 * d2 * chord);
    const mag = Math.min(20, Math.abs(kappa) * scaleMm);
    if (mag < 0.05) continue;
    const sign = kappa >= 0 ? -1 : 1;
    const nx = -((c.y - a.y) / chord) * sign;
    const ny = ((c.x - a.x) / chord) * sign;
    out.push({
      startMm: b,
      endMm: { x: roundCoordMm(b.x + nx * mag), y: roundCoordMm(b.y + ny * mag) },
    });
  }
  return out;
}
