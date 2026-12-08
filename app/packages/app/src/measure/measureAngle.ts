import type { Point2D, Vec2Mm, Vec3 } from '@3da/core';

export type MeasuredLine2D = {
  readonly id?: string | undefined;
  readonly a: Vec2Mm;
  readonly b: Vec2Mm;
};

export type LineAngle2DResult = {
  readonly acuteDeg: number;
  readonly obtuseDeg: number;
  readonly parallel: boolean;
  readonly apexMm: Vec2Mm;
  readonly dir1: Vec2Mm;
  readonly dir2: Vec2Mm;
};

function norm2(v: Vec2Mm): Vec2Mm | null {
  const len = Math.hypot(v.x, v.y);
  return len > 1e-9 ? { x: v.x / len, y: v.y / len } : null;
}

function orientTowardMidpoint(apex: Vec2Mm, line: MeasuredLine2D, unit: Vec2Mm): Vec2Mm {
  const mid = { x: (line.a.x + line.b.x) / 2, y: (line.a.y + line.b.y) / 2 };
  const dot = (mid.x - apex.x) * unit.x + (mid.y - apex.y) * unit.y;
  return dot >= 0 ? unit : { x: -unit.x, y: -unit.y };
}

/**
 * Computes acute/obtuse angle, intersection apex, and oriented unit arm vectors
 * between two 2D lines in sketch coordinates.
 */
export function computeLineAngle2D(
  l1: MeasuredLine2D,
  l2: MeasuredLine2D,
): LineAngle2DResult | null {
  const u1 = norm2({ x: l1.b.x - l1.a.x, y: l1.b.y - l1.a.y });
  const u2 = norm2({ x: l2.b.x - l2.a.x, y: l2.b.y - l2.a.y });
  if (!u1 || !u2) return null;

  const cross = u1.x * u2.y - u1.y * u2.x;
  const dot = Math.max(-1, Math.min(1, u1.x * u2.x + u1.y * u2.y));
  const rawDeg = (Math.acos(Math.abs(dot)) * 180) / Math.PI;
  const acuteDeg = Math.round(rawDeg * 10) / 10;
  const obtuseDeg = Math.round((180 - acuteDeg) * 10) / 10;
  const parallel = Math.abs(cross) < 1e-6;

  let apexMm: Vec2Mm;
  if (parallel) {
    apexMm = {
      x: (l1.a.x + l1.b.x + l2.a.x + l2.b.x) / 4,
      y: (l1.a.y + l1.b.y + l2.a.y + l2.b.y) / 4,
    };
  } else {
    const dx = l2.a.x - l1.a.x;
    const dy = l2.a.y - l1.a.y;
    const t = (dx * u2.y - dy * u2.x) / cross;
    apexMm = { x: l1.a.x + t * u1.x, y: l1.a.y + t * u1.y };
  }

  return {
    acuteDeg,
    obtuseDeg,
    parallel,
    apexMm,
    dir1: orientTowardMidpoint(apexMm, l1, u1),
    dir2: orientTowardMidpoint(apexMm, l2, u2),
  };
}

/** Builds an SVG arc path in screen px around `apex` between two screen-space points/directions. */
export function buildScreenAngleArcPath(
  apex: Point2D,
  dir1Px: Point2D,
  dir2Px: Point2D,
  radiusPx = 28,
): { readonly path: string; readonly labelAt: Point2D } | null {
  const len1 = Math.hypot(dir1Px.x, dir1Px.y);
  const len2 = Math.hypot(dir2Px.x, dir2Px.y);
  if (len1 < 1e-6 || len2 < 1e-6) return null;
  const u1 = { x: dir1Px.x / len1, y: dir1Px.y / len1 };
  const u2 = { x: dir2Px.x / len2, y: dir2Px.y / len2 };
  const dot = Math.max(-1, Math.min(1, u1.x * u2.x + u1.y * u2.y));
  const angle = Math.acos(dot);
  if (angle < 0.02 || angle > Math.PI - 0.02) return null;

  const p1 = { x: apex.x + u1.x * radiusPx, y: apex.y + u1.y * radiusPx };
  const p2 = { x: apex.x + u2.x * radiusPx, y: apex.y + u2.y * radiusPx };
  const cross = u1.x * u2.y - u1.y * u2.x;
  const sweep = cross >= 0 ? 1 : 0;
  const bis = { x: u1.x + u2.x, y: u1.y + u2.y };
  const bisLen = Math.hypot(bis.x, bis.y);
  const labelR = radiusPx + 18;
  const labelAt =
    bisLen > 1e-6
      ? { x: apex.x + (bis.x / bisLen) * labelR, y: apex.y + (bis.y / bisLen) * labelR }
      : { x: apex.x, y: apex.y - labelR };

  return {
    path: `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} A ${String(radiusPx)} ${String(radiusPx)} 0 0 ${String(sweep)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`,
    labelAt,
  };
}

export type EdgeAngle3DResult = {
  readonly acuteDeg: number;
  readonly obtuseDeg: number;
  readonly parallel: boolean;
  readonly apex3D: Vec3;
};

/** Computes acute/obtuse 3D angle and approximate apex between two linear 3D edge segments. */
export function computeEdgeAngle3D(
  seg1: { readonly a: Vec3; readonly b: Vec3 },
  seg2: { readonly a: Vec3; readonly b: Vec3 },
): EdgeAngle3DResult | null {
  const d1 = { x: seg1.b.x - seg1.a.x, y: seg1.b.y - seg1.a.y, z: seg1.b.z - seg1.a.z };
  const d2 = { x: seg2.b.x - seg2.a.x, y: seg2.b.y - seg2.a.y, z: seg2.b.z - seg2.a.z };
  const l1 = Math.hypot(d1.x, d1.y, d1.z);
  const l2 = Math.hypot(d2.x, d2.y, d2.z);
  if (l1 < 1e-6 || l2 < 1e-6) return null;
  const u1 = { x: d1.x / l1, y: d1.y / l1, z: d1.z / l1 };
  const u2 = { x: d2.x / l2, y: d2.y / l2, z: d2.z / l2 };
  const dot = Math.max(-1, Math.min(1, u1.x * u2.x + u1.y * u2.y + u1.z * u2.z));
  const acuteDeg = Math.round(((Math.acos(Math.abs(dot)) * 180) / Math.PI) * 10) / 10;
  const obtuseDeg = Math.round((180 - acuteDeg) * 10) / 10;
  const parallel = acuteDeg < 0.05;

  // Closest point on line 1 to line 2 for arc placement
  const w0 = { x: seg1.a.x - seg2.a.x, y: seg1.a.y - seg2.a.y, z: seg1.a.z - seg2.a.z };
  const b = u1.x * u2.x + u1.y * u2.y + u1.z * u2.z;
  const d = u1.x * w0.x + u1.y * w0.y + u1.z * w0.z;
  const e = u2.x * w0.x + u2.y * w0.y + u2.z * w0.z;
  const denom = 1 - b * b;
  let apex3D: Vec3;
  if (denom < 1e-6) {
    apex3D = {
      x: (seg1.a.x + seg1.b.x + seg2.a.x + seg2.b.x) / 4,
      y: (seg1.a.y + seg1.b.y + seg2.a.y + seg2.b.y) / 4,
      z: (seg1.a.z + seg1.b.z + seg2.a.z + seg2.b.z) / 4,
    };
  } else {
    const s = (b * e - d) / denom;
    const t = (e - b * d) / denom;
    const p1 = { x: seg1.a.x + s * u1.x, y: seg1.a.y + s * u1.y, z: seg1.a.z + s * u1.z };
    const p2 = { x: seg2.a.x + t * u2.x, y: seg2.a.y + t * u2.y, z: seg2.a.z + t * u2.z };
    apex3D = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2, z: (p1.z + p2.z) / 2 };
  }
  return { acuteDeg, obtuseDeg, parallel, apex3D };
}
