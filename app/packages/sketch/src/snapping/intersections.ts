import type { Vec2Mm } from '@3da/core';
import type { ThreePointArcGeometry } from '../geometry/arcMath';
import { distanceMm, roundCoordMm } from '../geometry/primitives';

const EPS = 1e-6;

function normalizePositiveDeg(deg: number): number {
  const mod = deg % 360;
  return mod < 0 ? mod + 360 : mod;
}

/** Checks whether angleDeg lies on the arc sweep. */
export function isAngleOnArc(arc: ThreePointArcGeometry, pointMm: Vec2Mm): boolean {
  if (arc.isCollinear) {
    return false;
  }
  const angleDeg =
    (Math.atan2(pointMm.y - arc.centerMm.y, pointMm.x - arc.centerMm.x) * 180) / Math.PI;
  const rel = arc.ccw
    ? normalizePositiveDeg(angleDeg - arc.startAngleDeg)
    : normalizePositiveDeg(arc.startAngleDeg - angleDeg);
  return rel <= arc.sweepDeg + 1e-4;
}

/** Returns proper intersection of segments [a1,a2] and [b1,b2], excluding shared endpoints. */
export function segmentSegmentIntersection(
  a1: Vec2Mm,
  a2: Vec2Mm,
  b1: Vec2Mm,
  b2: Vec2Mm,
): Vec2Mm | null {
  const dax = a2.x - a1.x;
  const day = a2.y - a1.y;
  const dbx = b2.x - b1.x;
  const dby = b2.y - b1.y;
  const denom = dax * dby - day * dbx;
  if (Math.abs(denom) <= EPS) {
    return null;
  }
  const dx = b1.x - a1.x;
  const dy = b1.y - a1.y;
  const t = (dx * dby - dy * dbx) / denom;
  const u = (dx * day - dy * dax) / denom;
  if (t < -EPS || t > 1 + EPS || u < -EPS || u > 1 + EPS) {
    return null;
  }
  const pt = { x: roundCoordMm(a1.x + t * dax), y: roundCoordMm(a1.y + t * day) };
  if (
    distanceMm(pt, a1) <= 1e-4 ||
    distanceMm(pt, a2) <= 1e-4 ||
    distanceMm(pt, b1) <= 1e-4 ||
    distanceMm(pt, b2) <= 1e-4
  ) {
    return null;
  }
  return pt;
}

/** Returns intersection points between segment [a1,a2] and a circle. */
export function segmentCircleIntersections(
  a1: Vec2Mm,
  a2: Vec2Mm,
  center: Vec2Mm,
  radius: number,
): readonly Vec2Mm[] {
  const dx = a2.x - a1.x;
  const dy = a2.y - a1.y;
  const fx = a1.x - center.x;
  const fy = a1.y - center.y;
  const a = dx * dx + dy * dy;
  if (a <= EPS || radius <= EPS) {
    return [];
  }
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - radius * radius;
  const disc = b * b - 4 * a * c;
  if (disc < -EPS) {
    return [];
  }
  const sqrtDisc = Math.sqrt(Math.max(0, disc));
  const ts = disc <= EPS ? [-b / (2 * a)] : [(-b - sqrtDisc) / (2 * a), (-b + sqrtDisc) / (2 * a)];
  const hits: Vec2Mm[] = [];
  for (const t of ts) {
    if (t >= -EPS && t <= 1 + EPS) {
      hits.push({ x: roundCoordMm(a1.x + t * dx), y: roundCoordMm(a1.y + t * dy) });
    }
  }
  return hits;
}

/** Returns intersection points between two circles. */
export function circleCircleIntersections(
  c1: Vec2Mm,
  r1: number,
  c2: Vec2Mm,
  r2: number,
): readonly Vec2Mm[] {
  const d = distanceMm(c1, c2);
  if (d <= EPS || d > r1 + r2 + EPS || d < Math.abs(r1 - r2) - EPS) {
    return [];
  }
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const hSq = r1 * r1 - a * a;
  const h = Math.sqrt(Math.max(0, hSq));
  const ux = (c2.x - c1.x) / d;
  const uy = (c2.y - c1.y) / d;
  const px = c1.x + a * ux;
  const py = c1.y + a * uy;
  if (h <= 1e-4) {
    return [{ x: roundCoordMm(px), y: roundCoordMm(py) }];
  }
  return [
    { x: roundCoordMm(px - h * uy), y: roundCoordMm(py + h * ux) },
    { x: roundCoordMm(px + h * uy), y: roundCoordMm(py - h * ux) },
  ];
}

/** Returns the nearest point on segment [a,b] to p. */
export function nearestPointOnSegment(p: Vec2Mm, a: Vec2Mm, b: Vec2Mm): Vec2Mm {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= EPS) {
    return a;
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return { x: roundCoordMm(a.x + t * dx), y: roundCoordMm(a.y + t * dy) };
}

/** Returns the nearest point on a circle's circumference to p. */
export function nearestPointOnCircle(p: Vec2Mm, center: Vec2Mm, radius: number): Vec2Mm {
  const d = distanceMm(p, center);
  if (d <= EPS) {
    return { x: roundCoordMm(center.x + radius), y: center.y };
  }
  const scale = radius / d;
  return {
    x: roundCoordMm(center.x + (p.x - center.x) * scale),
    y: roundCoordMm(center.y + (p.y - center.y) * scale),
  };
}

/** Returns the nearest point on a 3-point arc to p (or null if collinear). */
export function nearestPointOnArc(
  p: Vec2Mm,
  arc: ThreePointArcGeometry,
  startMm: Vec2Mm,
  endMm: Vec2Mm,
): Vec2Mm | null {
  if (arc.isCollinear || arc.radiusMm <= EPS) {
    return null;
  }
  const onCircle = nearestPointOnCircle(p, arc.centerMm, arc.radiusMm);
  if (isAngleOnArc(arc, onCircle)) {
    return onCircle;
  }
  return distanceMm(p, startMm) <= distanceMm(p, endMm) ? startMm : endMm;
}

/** Returns the perpendicular foot from ref onto segment [a,b] if it falls on the segment. */
export function perpendicularFootOnSegment(ref: Vec2Mm, a: Vec2Mm, b: Vec2Mm): Vec2Mm | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= EPS) {
    return null;
  }
  const t = ((ref.x - a.x) * dx + (ref.y - a.y) * dy) / lenSq;
  if (t < 0 || t > 1) {
    return null;
  }
  return { x: roundCoordMm(a.x + t * dx), y: roundCoordMm(a.y + t * dy) };
}

/** Returns tangent points on a circle from an external reference point ref. */
export function tangentPointsToCircle(
  ref: Vec2Mm,
  center: Vec2Mm,
  radius: number,
): readonly Vec2Mm[] {
  const d = distanceMm(ref, center);
  if (d <= radius + EPS || radius <= EPS) {
    return [];
  }
  const baseAngle = Math.atan2(ref.y - center.y, ref.x - center.x);
  const offset = Math.acos(Math.min(1, radius / d));
  return [
    {
      x: roundCoordMm(center.x + radius * Math.cos(baseAngle + offset)),
      y: roundCoordMm(center.y + radius * Math.sin(baseAngle + offset)),
    },
    {
      x: roundCoordMm(center.x + radius * Math.cos(baseAngle - offset)),
      y: roundCoordMm(center.y + radius * Math.sin(baseAngle - offset)),
    },
  ];
}
