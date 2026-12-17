import type { Point2 } from '../../photo-calibration/src/index';

/** Straight-line distance between two points. */
export function distance(a: Point2, b: Point2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Absolute horizontal and vertical offsets between two points. */
export function deltas(a: Point2, b: Point2): { readonly dx: number; readonly dy: number } {
  return { dx: Math.abs(b.x - a.x), dy: Math.abs(b.y - a.y) };
}

/** Sum of the segment lengths along an open path. */
export function polylineLength(points: readonly Point2[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    if (a && b) total += distance(a, b);
  }
  return total;
}

/** A circle in the measured plane. */
export type Circle2 = { readonly center: Point2; readonly radius: number };

/** The circle through three points, or `null` when they are (nearly) collinear. */
export function circleFromThreePoints(a: Point2, b: Point2, c: Point2): Circle2 | null {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  const scale = Math.max(distance(a, b), distance(b, c), distance(a, c));
  if (scale === 0 || Math.abs(d) < 1e-9 * scale * scale) return null;
  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;
  const x = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
  const y = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  const center = { x, y };
  return { center, radius: distance(center, a) };
}

/** The angle at `vertex` between rays to `a` and `b`, in degrees from 0 to 180. */
export function angleDegrees(a: Point2, vertex: Point2, b: Point2): number {
  const ux = a.x - vertex.x;
  const uy = a.y - vertex.y;
  const vx = b.x - vertex.x;
  const vy = b.y - vertex.y;
  const lu = Math.hypot(ux, uy);
  const lv = Math.hypot(vx, vy);
  if (lu === 0 || lv === 0) return 0;
  const cos = Math.min(1, Math.max(-1, (ux * vx + uy * vy) / (lu * lv)));
  return (Math.acos(cos) * 180) / Math.PI;
}

/** Least-squares circle through three or more points (Kasa fit), or `null` when it cannot be solved. */
export function fitCircle(points: readonly Point2[]): (Circle2 & { readonly rms: number }) | null {
  const n = points.length;
  if (n < 3) return null;
  let mx = 0;
  let my = 0;
  for (const p of points) {
    mx += p.x;
    my += p.y;
  }
  mx /= n;
  my /= n;
  let suu = 0;
  let suv = 0;
  let svv = 0;
  let suuu = 0;
  let svvv = 0;
  let suvv = 0;
  let svuu = 0;
  for (const p of points) {
    const u = p.x - mx;
    const v = p.y - my;
    suu += u * u;
    suv += u * v;
    svv += v * v;
    suuu += u * u * u;
    svvv += v * v * v;
    suvv += u * v * v;
    svuu += v * u * u;
  }
  const det = suu * svv - suv * suv;
  if (Math.abs(det) < 1e-12 * (suu + svv) * (suu + svv)) return null;
  const rhs1 = 0.5 * (suuu + suvv);
  const rhs2 = 0.5 * (svvv + svuu);
  const uc = (rhs1 * svv - rhs2 * suv) / det;
  const vc = (rhs2 * suu - rhs1 * suv) / det;
  const center = { x: uc + mx, y: vc + my };
  const radius = Math.sqrt(uc * uc + vc * vc + (suu + svv) / n);
  let sq = 0;
  for (const p of points) sq += (distance(center, p) - radius) ** 2;
  return { center, radius, rms: Math.sqrt(sq / n) };
}

/** Result of a bolt-circle fit through hole centers. */
export type BoltCircle = {
  readonly center: Point2;
  readonly diameter: number;
  readonly holeCount: number;
  /** Angle between neighbouring holes when they are evenly spaced (360 / count). */
  readonly pitchDegrees: number;
  /** True when every gap between neighbouring holes is within 5 degrees of the even pitch. */
  readonly evenlySpaced: boolean;
  /** RMS distance of the hole centers from the fitted circle, in the input units. */
  readonly rms: number;
};

/** Fits a bolt circle through three or more hole centers. */
export function boltCircle(centers: readonly Point2[]): BoltCircle | null {
  const fit = fitCircle(centers);
  if (!fit) return null;
  const count = centers.length;
  const angles = centers
    .map((p) => Math.atan2(p.y - fit.center.y, p.x - fit.center.x))
    .sort((a, b) => a - b);
  const pitch = 360 / count;
  let even = true;
  for (let i = 0; i < angles.length; i += 1) {
    const a = angles[i] ?? 0;
    const next = angles[(i + 1) % angles.length] ?? 0;
    let gap = ((next - a) * 180) / Math.PI;
    if (gap <= 0) gap += 360;
    if (Math.abs(gap - pitch) > 5) even = false;
  }
  return {
    center: fit.center,
    diameter: fit.radius * 2,
    holeCount: count,
    pitchDegrees: pitch,
    evenlySpaced: even,
    rms: fit.rms,
  };
}
