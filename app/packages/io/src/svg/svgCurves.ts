import type { UserCurve } from './svgPath';
import {
  applySvgMat,
  arcMidpoint,
  circleThrough,
  svgDistance,
  type SvgMat,
  type SvgPt,
} from './svgMath';
import type { UserScale } from './svgUnits';

/** Sketch-millimetre geometry. Y is already flipped (SVG down → sketch −Y). */

export type SvgCurveMode = 'auto' | 'arcs' | 'splines';
export type SvgEllipseMode = 'ellipse' | 'spline';

export type SketchPrimitive =
  | { readonly kind: 'line'; readonly a: SvgPt; readonly b: SvgPt }
  | { readonly kind: 'circle'; readonly c: SvgPt; readonly r: number }
  | { readonly kind: 'arc'; readonly start: SvgPt; readonly mid: SvgPt; readonly end: SvgPt }
  | {
      readonly kind: 'ellipse';
      readonly c: SvgPt;
      readonly majorRadiusMm: number;
      readonly minorRadiusMm: number;
      readonly angleDeg: number;
    }
  | { readonly kind: 'poly'; readonly points: readonly SvgPt[]; readonly closed: boolean }
  | { readonly kind: 'spline'; readonly points: readonly SvgPt[]; readonly closed: boolean };

const CHORD_MM = 0.05;

function toSketch(point: SvgPt, matrix: SvgMat, scale: UserScale, factor: number): SvgPt {
  const mapped = applySvgMat(matrix, point);
  return { x: mapped.x * scale.sx * factor, y: -(mapped.y * scale.sy * factor) };
}

function distToChord(point: SvgPt, a: SvgPt, b: SvgPt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len <= 1e-9) return svgDistance(point, a);
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (len * len)));
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}

function midpoint(a: SvgPt, b: SvgPt): SvgPt {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function flattenCubic(a: SvgPt, c1: SvgPt, c2: SvgPt, b: SvgPt, out: SvgPt[], depth: number): void {
  const flat = distToChord(c1, a, b) <= CHORD_MM && distToChord(c2, a, b) <= CHORD_MM;
  if (depth > 6 || flat) {
    out.push(b);
    return;
  }
  const ab = midpoint(a, c1);
  const bc = midpoint(c1, c2);
  const cd = midpoint(c2, b);
  const abbc = midpoint(ab, bc);
  const bccd = midpoint(bc, cd);
  const mid = midpoint(abbc, bccd);
  flattenCubic(a, ab, abbc, mid, out, depth + 1);
  flattenCubic(mid, bccd, cd, b, out, depth + 1);
}

function flattenQuad(a: SvgPt, c: SvgPt, b: SvgPt, out: SvgPt[], depth: number): void {
  if (depth > 6 || distToChord(c, a, b) <= CHORD_MM) {
    out.push(b);
    return;
  }
  const ac = midpoint(a, c);
  const cb = midpoint(c, b);
  const mid = midpoint(ac, cb);
  flattenQuad(a, ac, mid, out, depth + 1);
  flattenQuad(mid, cb, b, out, depth + 1);
}

function asLineOrPoly(
  start: SvgPt,
  points: readonly SvgPt[],
  curveMode: SvgCurveMode,
): SketchPrimitive[] {
  const all = [start, ...points];
  const end = all[all.length - 1] ?? start;
  const straight = all.every((point) => distToChord(point, start, end) <= CHORD_MM);
  if (straight) {
    if (svgDistance(start, end) <= 1e-6) return [];
    return [{ kind: 'line', a: start, b: end }];
  }
  return [{ kind: curveMode === 'arcs' ? 'poly' : 'spline', points: all, closed: false }];
}

/** Exact circular arcs only: radial error within 0.01% of the radius (or 0.001 mm). */
function asArc(points: readonly SvgPt[]): SketchPrimitive | null {
  const start = points[0];
  const end = points[points.length - 1];
  const probe = points[Math.floor(points.length / 2)];
  if (!start || !end || !probe || points.length < 3) return null;
  const circle = circleThrough(start, probe, end);
  if (!circle || !(circle.r > 1e-6)) return null;
  const limit = Math.max(0.001, circle.r * 0.0001);
  for (const point of points) {
    if (Math.abs(svgDistance(circle.c, point) - circle.r) > limit) return null;
  }
  return {
    kind: 'arc',
    start,
    mid: arcMidpoint(circle.c, start, probe, end),
    end,
  };
}

function fromSamples(
  start: SvgPt,
  samples: readonly SvgPt[],
  curveMode: SvgCurveMode,
): SketchPrimitive[] {
  const points = [start, ...samples];
  if (curveMode === 'splines') {
    const hasSpan = points.some((point) => svgDistance(point, start) > 1e-6);
    return hasSpan ? [{ kind: 'spline', points, closed: false }] : [];
  }
  const arc = asArc(points);
  if (arc) return [arc];
  return asLineOrPoly(start, samples, curveMode);
}

function curveSamples(
  curve: UserCurve,
  map: (p: SvgPt) => SvgPt,
  curveMode: SvgCurveMode,
): SketchPrimitive[] {
  if (curve.kind === 'line') {
    const a = map(curve.a);
    const b = map(curve.b);
    if (svgDistance(a, b) <= 1e-6) return [];
    return [{ kind: 'line', a, b }];
  }
  if (curve.kind === 'cubic') {
    const a = map(curve.a);
    const samples: SvgPt[] = [];
    flattenCubic(a, map(curve.c1), map(curve.c2), map(curve.b), samples, 0);
    return fromSamples(a, samples, curveMode);
  }
  if (curve.kind === 'quad') {
    const a = map(curve.a);
    const samples: SvgPt[] = [];
    flattenQuad(a, map(curve.c), map(curve.b), samples, 0);
    return fromSamples(a, samples, curveMode);
  }
  return sampleEllipticalArc(curve, map, curveMode);
}

function arcCenter(
  curve: Extract<UserCurve, { kind: 'earc' }>,
): { cx: number; cy: number; rx: number; ry: number; t1: number; dt: number } | null {
  const rx = curve.rx;
  const ry = curve.ry;
  if (!(rx > 0) || !(ry > 0)) return null;
  const phi = (curve.rotDeg * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (curve.a.x - curve.b.x) / 2;
  const dy = (curve.a.y - curve.b.y) / 2;
  const x1p = cos * dx + sin * dy;
  const y1p = -sin * dx + cos * dy;
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  const rx2 = lam > 1 ? rx * Math.sqrt(lam) : rx;
  const ry2 = lam > 1 ? ry * Math.sqrt(lam) : ry;
  const num = rx2 * rx2 * ry2 * ry2 - rx2 * rx2 * y1p * y1p - ry2 * ry2 * x1p * x1p;
  const den = rx2 * rx2 * y1p * y1p + ry2 * ry2 * x1p * x1p;
  if (!(den > 1e-12)) return null;
  const coef = (curve.large === curve.sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cxp = Number.isFinite(coef) ? (coef * rx2 * y1p) / ry2 : 0;
  const cyp = Number.isFinite(coef) ? (coef * -ry2 * x1p) / rx2 : 0;
  const cx = cos * cxp - sin * cyp + (curve.a.x + curve.b.x) / 2;
  const cy = sin * cxp + cos * cyp + (curve.a.y + curve.b.y) / 2;
  const angle = (ux: number, uy: number, vx: number, vy: number): number => {
    const sign = ux * vy - uy * vx < 0 ? -1 : 1;
    const dot = ux * vx + uy * vy;
    const n = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    return n <= 1e-12 ? 0 : sign * Math.acos(Math.max(-1, Math.min(1, dot / n)));
  };
  const t1 = angle(1, 0, (x1p - cxp) / rx2, (y1p - cyp) / ry2);
  let dt = angle((x1p - cxp) / rx2, (y1p - cyp) / ry2, (-x1p - cxp) / rx2, (-y1p - cyp) / ry2);
  if (!curve.sweep && dt > 0) dt -= Math.PI * 2;
  if (curve.sweep && dt < 0) dt += Math.PI * 2;
  return { cx, cy, rx: rx2, ry: ry2, t1, dt };
}

function pointOnEllipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  phi: number,
  theta: number,
): SvgPt {
  const cosP = Math.cos(phi);
  const sinP = Math.sin(phi);
  return {
    x: cosP * rx * Math.cos(theta) - sinP * ry * Math.sin(theta) + cx,
    y: sinP * rx * Math.cos(theta) + cosP * ry * Math.sin(theta) + cy,
  };
}

function sampleEllipticalArc(
  curve: Extract<UserCurve, { kind: 'earc' }>,
  map: (p: SvgPt) => SvgPt,
  curveMode: SvgCurveMode,
): SketchPrimitive[] {
  const center = arcCenter(curve);
  if (!center) {
    const a = map(curve.a);
    const b = map(curve.b);
    return svgDistance(a, b) <= 1e-6 ? [] : [{ kind: 'line', a, b }];
  }
  const steps = Math.max(8, Math.ceil(Math.abs(center.dt) / (Math.PI / 12)));
  const phi = (curve.rotDeg * Math.PI) / 180;
  const samples: SvgPt[] = [];
  for (let i = 1; i <= steps; i += 1) {
    const theta = center.t1 + (center.dt * i) / steps;
    samples.push(map(pointOnEllipse(center.cx, center.cy, center.rx, center.ry, phi, theta)));
  }
  return fromSamples(map(curve.a), samples, curveMode);
}

/** Converts user-space curves into sketch primitives (mm, Y flipped). */
export function curvesToPrimitives(
  curves: readonly UserCurve[],
  matrix: SvgMat,
  scale: UserScale,
  factor: number,
  curveMode: SvgCurveMode = 'auto',
): SketchPrimitive[] {
  const map = (point: SvgPt): SvgPt => toSketch(point, matrix, scale, factor);
  return curves.flatMap((curve) => curveSamples(curve, map, curveMode));
}

function ellipseFromAxes(
  c: SvgPt,
  vx: SvgPt,
  vy: SvgPt,
): Extract<SketchPrimitive, { kind: 'ellipse' }> | null {
  const a = vx.x * vx.x + vy.x * vy.x;
  const b = vx.x * vx.y + vy.x * vy.y;
  const d = vx.y * vx.y + vy.y * vy.y;
  const tr = a + d;
  const diff = a - d;
  const disc = Math.hypot(diff, 2 * b);
  const majorRadiusMm = Math.sqrt((tr + disc) / 2);
  const minorRadiusMm = Math.sqrt(Math.max(0, (tr - disc) / 2));
  if (!(minorRadiusMm > 1e-6)) return null;
  let angleDeg = disc <= 1e-12 ? 0 : (0.5 * Math.atan2(2 * b, diff) * 180) / Math.PI;
  if (angleDeg >= 180) angleDeg -= 360;
  if (angleDeg < -180) angleDeg += 360;
  return { kind: 'ellipse', c, majorRadiusMm, minorRadiusMm, angleDeg };
}

/** An ellipse element. Circular cases become a circle; others become an ellipse entity, closed spline, or polyline. */
export function ellipsePrimitive(
  center: SvgPt,
  rxInput: number,
  ryInput: number,
  matrix: SvgMat,
  scale: UserScale,
  factor: number,
  curveMode: SvgCurveMode = 'auto',
  ellipseMode: SvgEllipseMode = 'spline',
): SketchPrimitive[] {
  if (!(rxInput > 0) || !(ryInput > 0)) return [];
  const map = (point: SvgPt): SvgPt => toSketch(point, matrix, scale, factor);
  const c = map(center);
  const px = map({ x: center.x + rxInput, y: center.y });
  const py = map({ x: center.x, y: center.y + ryInput });
  const vx = { x: px.x - c.x, y: px.y - c.y };
  const vy = { x: py.x - c.x, y: py.y - c.y };
  const rx = Math.hypot(vx.x, vx.y);
  const ry = Math.hypot(vy.x, vy.y);
  const dot = Math.abs(vx.x * vy.x + vx.y * vy.y);
  if (rx > 1e-6 && Math.abs(rx - ry) <= Math.max(0.001, rx * 0.0001) && dot <= rx * ry * 1e-4) {
    return [{ kind: 'circle', c, r: (rx + ry) / 2 }];
  }
  if (ellipseMode === 'ellipse' && curveMode !== 'arcs') {
    const ellipse = ellipseFromAxes(c, vx, vy);
    if (ellipse) return [ellipse];
  }
  const points: SvgPt[] = [];
  for (let i = 0; i < 32; i += 1) {
    const t = (i / 32) * Math.PI * 2;
    points.push(map({ x: center.x + rxInput * Math.cos(t), y: center.y + ryInput * Math.sin(t) }));
  }
  const kind = curveMode === 'arcs' || ellipseMode !== 'spline' ? 'poly' : 'spline';
  return [{ kind, points, closed: true }];
}

/** A circle element. Non-uniform scale becomes a sampled closed spline or polyline. */
export function circlePrimitive(
  center: SvgPt,
  radius: number,
  matrix: SvgMat,
  scale: UserScale,
  factor: number,
  curveMode: SvgCurveMode = 'auto',
): SketchPrimitive[] {
  return ellipsePrimitive(center, radius, radius, matrix, scale, factor, curveMode);
}
