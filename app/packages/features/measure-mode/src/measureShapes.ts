import type { Point2 } from '../../photo-calibration/src/index';
import { circleFromThreePoints, distance, type Circle2 } from './measureMath';

/** Standard fillet radii in millimetres, ascending (the gauge set the Fillet tool matches against). */
export const FILLET_RADII_MM: readonly number[] = [
  0.5, 0.8, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 16, 20, 25,
];

/** Unsigned area of a simple polygon (shoelace formula; the last point joins back to the first). */
export function polygonArea(points: readonly Point2[]): number {
  const n = points.length;
  if (n < 3) return 0;
  // Work relative to the first point so far-away coordinates keep their precision.
  const o = points[0] as Point2;
  let sum = 0;
  for (let i = 0; i < n; i += 1) {
    const a = points[i] as Point2;
    const b = points[(i + 1) % n] as Point2;
    sum += (a.x - o.x) * (b.y - o.y) - (b.x - o.x) * (a.y - o.y);
  }
  return Math.abs(sum) / 2;
}

/** Length of the closed outline: every edge, including the one back to the first point. */
export function polygonPerimeter(points: readonly Point2[]): number {
  const n = points.length;
  if (n < 2) return 0;
  let total = 0;
  for (let i = 0; i < n; i += 1) {
    total += distance(points[i] as Point2, points[(i + 1) % n] as Point2);
  }
  return total;
}

function cross(o: Point2, a: Point2, b: Point2): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

/** Convex hull (Andrew monotone chain), counter-clockwise, with collinear points removed. */
export function convexHull(points: readonly Point2[]): readonly Point2[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const unique = sorted.filter((p, i) => {
    const prev = sorted[i - 1];
    return !prev || prev.x !== p.x || prev.y !== p.y;
  });
  if (unique.length < 3) return unique;
  const build = (list: readonly Point2[]): Point2[] => {
    const chain: Point2[] = [];
    for (const p of list) {
      while (
        chain.length >= 2 &&
        cross(chain[chain.length - 2] as Point2, chain[chain.length - 1] as Point2, p) <= 0
      )
        chain.pop();
      chain.push(p);
    }
    chain.pop();
    return chain;
  };
  const lower = build(unique);
  const upper = build([...unique].reverse());
  return [...lower, ...upper];
}

/** An axis-aligned box in the measured plane. */
export type AxisBox = {
  readonly min: Point2;
  readonly max: Point2;
  readonly width: number;
  readonly height: number;
};

/** The smallest axis-aligned box around the points, or `null` for an empty list. */
export function boundingBox(points: readonly Point2[]): AxisBox | null {
  const first = points[0];
  if (!first) return null;
  let minX = first.x;
  let maxX = first.x;
  let minY = first.y;
  let maxY = first.y;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  return {
    min: { x: minX, y: minY },
    max: { x: maxX, y: maxY },
    width: maxX - minX,
    height: maxY - minY,
  };
}

/** A rotated rectangle: the long side is `width`, `angleDegrees` is its direction in [0, 180). */
export type RotatedBox = {
  readonly center: Point2;
  readonly width: number;
  readonly height: number;
  readonly angleDegrees: number;
  readonly area: number;
  readonly corners: readonly Point2[];
};

type Frame = { readonly ux: number; readonly uy: number };
type Extent = { sMin: number; sMax: number; tMin: number; tMax: number };

function extentAlong(hull: readonly Point2[], origin: Point2, f: Frame): Extent {
  const e: Extent = { sMin: Infinity, sMax: -Infinity, tMin: Infinity, tMax: -Infinity };
  for (const p of hull) {
    const dx = p.x - origin.x;
    const dy = p.y - origin.y;
    const s = dx * f.ux + dy * f.uy;
    const t = -dx * f.uy + dy * f.ux;
    e.sMin = Math.min(e.sMin, s);
    e.sMax = Math.max(e.sMax, s);
    e.tMin = Math.min(e.tMin, t);
    e.tMax = Math.max(e.tMax, t);
  }
  return e;
}

function boxFromExtent(origin: Point2, f: Frame, e: Extent): RotatedBox {
  const at = (s: number, t: number): Point2 => ({
    x: origin.x + s * f.ux - t * f.uy,
    y: origin.y + s * f.uy + t * f.ux,
  });
  let width = e.sMax - e.sMin;
  let height = e.tMax - e.tMin;
  let angle = Math.atan2(f.uy, f.ux);
  if (width < height) {
    [width, height] = [height, width];
    angle += Math.PI / 2;
  }
  let degrees = ((((angle * 180) / Math.PI) % 180) + 180) % 180;
  if (degrees >= 180 - 1e-9) degrees = 0;
  return {
    center: at((e.sMin + e.sMax) / 2, (e.tMin + e.tMax) / 2),
    width,
    height,
    angleDegrees: degrees,
    area: width * height,
    corners: [at(e.sMin, e.tMin), at(e.sMax, e.tMin), at(e.sMax, e.tMax), at(e.sMin, e.tMax)],
  };
}

/**
 * The minimum-area enclosing rectangle (rotating calipers over the convex hull: the best
 * rectangle always has one side on a hull edge). `null` for fewer than two distinct points.
 */
export function minAreaBox(points: readonly Point2[]): RotatedBox | null {
  const hull = convexHull(points);
  const origin = hull[0];
  if (!origin || hull.length < 2) return null;
  let best: { frame: Frame; extent: Extent; area: number } | null = null;
  for (let i = 0; i < hull.length; i += 1) {
    const a = hull[i] as Point2;
    const b = hull[(i + 1) % hull.length] as Point2;
    const len = distance(a, b);
    if (len === 0) continue;
    const frame = { ux: (b.x - a.x) / len, uy: (b.y - a.y) / len };
    const extent = extentAlong(hull, origin, frame);
    const area = (extent.sMax - extent.sMin) * (extent.tMax - extent.tMin);
    if (!best || area < best.area - 1e-12 * (1 + best.area)) best = { frame, extent, area };
  }
  return best ? boxFromExtent(origin, best.frame, best.extent) : null;
}

/** A circular arc: `sweep` is signed radians from `startAngle`, `angleDegrees` its size. */
export type Arc2 = Circle2 & {
  readonly startAngle: number;
  readonly sweep: number;
  readonly length: number;
  readonly angleDegrees: number;
};

const TAU = Math.PI * 2;

function counterClockwise(from: number, to: number): number {
  return (((to - from) % TAU) + TAU) % TAU;
}

/** The arc from `a` through `b` to `c`, or `null` when the three points are (nearly) collinear. */
export function arcFromThreePoints(a: Point2, b: Point2, c: Point2): Arc2 | null {
  const circle = circleFromThreePoints(a, b, c);
  if (!circle) return null;
  const angleOf = (p: Point2): number => Math.atan2(p.y - circle.center.y, p.x - circle.center.x);
  const start = angleOf(a);
  const toMid = counterClockwise(start, angleOf(b));
  const toEnd = counterClockwise(start, angleOf(c));
  const sweep = toMid <= toEnd ? toEnd : toEnd - TAU;
  return {
    ...circle,
    startAngle: start,
    sweep,
    length: circle.radius * Math.abs(sweep),
    angleDegrees: (Math.abs(sweep) * 180) / Math.PI,
  };
}

/** `segments + 1` points along the arc, from its start to its end. */
export function sampleArc(arc: Arc2, segments: number): readonly Point2[] {
  const out: Point2[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = arc.startAngle + (arc.sweep * i) / segments;
    out.push({
      x: arc.center.x + Math.cos(t) * arc.radius,
      y: arc.center.y + Math.sin(t) * arc.radius,
    });
  }
  return out;
}

/** The standard radius closest to `radius` (smaller one on a tie) and `radius - standard`. */
export function nearestStandardRadius(
  radius: number,
  list: readonly number[] = FILLET_RADII_MM,
): { readonly standard: number; readonly deviation: number } {
  let standard = radius;
  let gap = Infinity;
  for (const candidate of list) {
    const d = Math.abs(radius - candidate);
    if (d < gap) {
      gap = d;
      standard = candidate;
    }
  }
  return { standard, deviation: radius - standard };
}

/** A numbered dot drawn over the photo. */
export type NumberedMarker = { readonly pt: Point2; readonly text: string };

/** Numbers picked points from 1 in pick order (the Count tool). */
export function numberMarkers(points: readonly Point2[]): readonly NumberedMarker[] {
  return points.map((pt, i) => ({ pt, text: (i + 1).toString() }));
}
