import { rotateVec3EulerDeg, type Vec3, type Vec3Mm } from '@3da/core';

export type Mat3 = readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number],
];

const RAD_TO_DEG = 180 / Math.PI;
const EPS = 1e-6;

export function sub3(a: Vec3Mm, b: Vec3Mm): Vec3Mm {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function add3(a: Vec3Mm, b: Vec3Mm): Vec3Mm {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function scale3(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function len3(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

export function norm3(v: Vec3): Vec3 {
  const l = len3(v);
  return l > EPS ? { x: v.x / l, y: v.y / l, z: v.z / l } : { x: 0, y: 0, z: 1 };
}

export function anyOrthogonalUnit(dir: Vec3): Vec3 {
  const u = norm3(dir);
  const candidate: Vec3 = Math.abs(u.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  return norm3(cross3(u, candidate));
}

/** Rotates vector `v` by extrinsic XYZ (`Rx -> Ry -> Rz`) angles in degrees. */
export function applyExtrinsicRotation(v: Vec3, rotDeg: Vec3): Vec3 {
  return rotateVec3EulerDeg(v, rotDeg);
}

/** Builds a 3x3 rotation matrix carrying unit vector `fromUnit` onto `toUnit`. */
export function rotationMatrixFromVectors(fromUnit: Vec3, toUnit: Vec3): Mat3 {
  const a = norm3(fromUnit);
  const b = norm3(toUnit);
  const d = dot3(a, b);
  if (d > 1 - EPS) {
    return [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
  }
  if (d < -1 + EPS) {
    const axis = anyOrthogonalUnit(a);
    return [
      [2 * axis.x * axis.x - 1, 2 * axis.x * axis.y, 2 * axis.x * axis.z],
      [2 * axis.y * axis.x, 2 * axis.y * axis.y - 1, 2 * axis.y * axis.z],
      [2 * axis.z * axis.x, 2 * axis.z * axis.y, 2 * axis.z * axis.z - 1],
    ];
  }
  const v = cross3(a, b);
  const k = 1 / (1 + d);
  const xx = -v.z * v.z - v.y * v.y;
  const yy = -v.z * v.z - v.x * v.x;
  const zz = -v.y * v.y - v.x * v.x;
  const xy = v.x * v.y;
  const xz = v.x * v.z;
  const yz = v.y * v.z;
  return [
    [1 + xx * k, -v.z + xy * k, v.y + xz * k],
    [v.z + xy * k, 1 + yy * k, -v.x + yz * k],
    [-v.y + xz * k, v.x + yz * k, 1 + zz * k],
  ];
}

function cleanDeg(deg: number): number {
  return Math.abs(deg) < 1e-6 ? 0 : deg;
}

/** Decomposes `R = Rz(z) * Ry(y) * Rx(x)` (matching `rotateVec3EulerDeg`) to degrees. */
export function rotationMatrixToExtrinsicXyzDeg(m: Mat3): Vec3 {
  const m20 = m[2][0];
  const clamped = Math.max(-1, Math.min(1, -m20));
  const ry = Math.asin(clamped);
  if (Math.abs(Math.abs(m20) - 1) > 1e-6) {
    const rx = Math.atan2(m[2][1], m[2][2]);
    const rz = Math.atan2(m[1][0], m[0][0]);
    return {
      x: cleanDeg(rx * RAD_TO_DEG),
      y: cleanDeg(ry * RAD_TO_DEG),
      z: cleanDeg(rz * RAD_TO_DEG),
    };
  }
  const rx = Math.atan2(-m[1][2], m[1][1]);
  return {
    x: cleanDeg(rx * RAD_TO_DEG),
    y: cleanDeg(ry * RAD_TO_DEG),
    z: 0,
  };
}

/** Computes extrinsic XYZ degrees rotating `fromUnit` onto `toUnit`. */
export function rotationDegBetweenVectors(fromUnit: Vec3, toUnit: Vec3): Vec3 | undefined {
  const deg = rotationMatrixToExtrinsicXyzDeg(rotationMatrixFromVectors(fromUnit, toUnit));
  if (Math.abs(deg.x) < 1e-5 && Math.abs(deg.y) < 1e-5 && Math.abs(deg.z) < 1e-5) {
    return undefined;
  }
  return deg;
}

/** Closest point on segment `[a, b]` to `p`. */
export function closestPointOnSegment(p: Vec3Mm, a: Vec3Mm, b: Vec3Mm): Vec3Mm {
  const ab = sub3(b, a);
  const abLenSq = dot3(ab, ab);
  if (abLenSq < EPS * EPS) return a;
  const ap = sub3(p, a);
  const t = Math.max(0, Math.min(1, dot3(ap, ab) / abLenSq));
  return add3(a, scale3(ab, t));
}
