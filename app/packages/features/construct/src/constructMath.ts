import type { Vec3, Vec3Mm } from '@3da/core';

export type AxisPose3D = {
  readonly originMm: Vec3Mm;
  readonly direction: Vec3;
};

const dot3 = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const add3 = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub3 = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const scale3 = (v: Vec3, s: number): Vec3 => ({ x: v.x * s, y: v.y * s, z: v.z * s });
const cross3 = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return len < 1e-12 ? { x: 0, y: 0, z: 1 } : scale3(v, 1 / len);
}

/** Computes a construction axis through two distinct 3D points, or null if coincident. */
export function computeAxisFromTwoPoints(a: Vec3Mm, b: Vec3Mm): AxisPose3D | null {
  const delta = sub3(b, a);
  if (Math.hypot(delta.x, delta.y, delta.z) < 1e-6) return null;
  return { originMm: a, direction: normalize3(delta) };
}

/** Computes the intersection line of two non-parallel planes, or null if parallel. */
export function computeAxisFromPlaneIntersection(
  originA: Vec3Mm,
  normalA: Vec3,
  originB: Vec3Mm,
  normalB: Vec3,
): AxisPose3D | null {
  const n1 = normalize3(normalA);
  const n2 = normalize3(normalB);
  const dir = cross3(n1, n2);
  const det = dot3(dir, dir);
  if (det < 1e-9) return null;
  const d1 = dot3(n1, originA);
  const d2 = dot3(n2, originB);
  const p0 = scale3(add3(scale3(cross3(n2, dir), d1), scale3(cross3(dir, n1), d2)), 1 / det);
  return { originMm: p0, direction: normalize3(dir) };
}

/** Computes the exact midpoint between two 3D points. */
export function computePointMidpoint(a: Vec3Mm, b: Vec3Mm): Vec3Mm {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
}

/** Computes the intersection of a line/axis `(lineOrigin, lineDir)` and plane `(planeOrigin, planeNormal)`. */
export function computePointPlaneLineIntersection(
  planeOrigin: Vec3Mm,
  planeNormal: Vec3,
  lineOrigin: Vec3Mm,
  lineDir: Vec3,
): Vec3Mm | null {
  const n = normalize3(planeNormal);
  const denom = dot3(n, lineDir);
  if (Math.abs(denom) < 1e-6) return null;
  const t = dot3(n, sub3(planeOrigin, lineOrigin)) / denom;
  return add3(lineOrigin, scale3(lineDir, t));
}
