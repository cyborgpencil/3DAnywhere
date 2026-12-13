import type { Vec3, Vec3Mm } from '../document/types';

export const IDENTITY_SCALE: Vec3 = { x: 1, y: 1, z: 1 };
export const MIN_SCALE_FACTOR = 0.05;
export const MAX_SCALE_FACTOR = 100;

/** Clamps a finite positive scale factor into safe CAD bounds. */
export function clampScaleFactor(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(MIN_SCALE_FACTOR, Math.min(MAX_SCALE_FACTOR, value));
}

/** True when scale is omitted or all components equal 1 within tolerance. */
export function isIdentityScale(scale: Vec3 | undefined): boolean {
  if (!scale) return true;
  return (
    Math.abs(scale.x - 1) < 1e-6 && Math.abs(scale.y - 1) < 1e-6 && Math.abs(scale.z - 1) < 1e-6
  );
}

/** True when scale is omitted or all axes have equal factors. */
export function isUniformScale(scale: Vec3 | undefined): boolean {
  if (!scale) return true;
  return Math.abs(scale.x - scale.y) < 1e-6 && Math.abs(scale.y - scale.z) < 1e-6;
}

function rotateAroundAxis(v: Vec3, axis: 'x' | 'y' | 'z', deg: number): Vec3 {
  if (Math.abs(deg) < 1e-9) return v;
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  if (axis === 'x') return { x: v.x, y: v.y * c - v.z * s, z: v.y * s + v.z * c };
  if (axis === 'y') return { x: v.x * c + v.z * s, y: v.y, z: -v.x * s + v.z * c };
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c, z: v.z };
}

/** Returns true when an Euler rotation vector has all zero angles (within tolerance). */
export function isZeroVec3Deg(rotDeg: Vec3 | undefined): boolean {
  if (!rotDeg) return true;
  return Math.abs(rotDeg.x) < 1e-9 && Math.abs(rotDeg.y) < 1e-9 && Math.abs(rotDeg.z) < 1e-9;
}

/** Applies XYZ Euler rotation in degrees around the origin. */
export function rotateVec3EulerDeg(v: Vec3, rotDeg: Vec3): Vec3 {
  if (isZeroVec3Deg(rotDeg)) return v;
  const rx = rotateAroundAxis(v, 'x', rotDeg.x);
  const rxy = rotateAroundAxis(rx, 'y', rotDeg.y);
  return rotateAroundAxis(rxy, 'z', rotDeg.z);
}

/** Applies XYZ Euler rotation around `pivotMm` and then translates by `deltaMm`. */
export function transformPointEulerDeg(
  point: Vec3Mm,
  pivotMm: Vec3Mm,
  rotDeg: Vec3 | undefined,
  deltaMm: Vec3Mm,
): Vec3Mm {
  return transformPointTransform(point, pivotMm, deltaMm, rotDeg);
}

/** Scales around `pivotMm`, applies XYZ Euler rotation around `pivotMm`, then translates by `deltaMm`. */
export function transformPointTransform(
  point: Vec3Mm,
  pivotMm: Vec3Mm,
  deltaMm: Vec3Mm,
  rotDeg?: Vec3,
  scale?: Vec3,
): Vec3Mm {
  const sx = scale?.x ?? 1;
  const sy = scale?.y ?? 1;
  const sz = scale?.z ?? 1;
  const rel = {
    x: (point.x - pivotMm.x) * sx,
    y: (point.y - pivotMm.y) * sy,
    z: (point.z - pivotMm.z) * sz,
  };
  const rotated = rotDeg ? rotateVec3EulerDeg(rel, rotDeg) : rel;
  return {
    x: pivotMm.x + rotated.x + deltaMm.x,
    y: pivotMm.y + rotated.y + deltaMm.y,
    z: pivotMm.z + rotated.z + deltaMm.z,
  };
}

/** Exact inverse of `transformPointTransform` when `pivotMm` is known and scale factors are non-zero. */
export function inverseTransformPointTransform(
  transformed: Vec3Mm,
  pivotMm: Vec3Mm,
  deltaMm: Vec3Mm,
  rotDeg?: Vec3,
  scale?: Vec3,
): Vec3Mm {
  let rel: Vec3 = {
    x: transformed.x - deltaMm.x - pivotMm.x,
    y: transformed.y - deltaMm.y - pivotMm.y,
    z: transformed.z - deltaMm.z - pivotMm.z,
  };
  if (rotDeg && !isZeroVec3Deg(rotDeg)) {
    rel = rotateAroundAxis(rel, 'z', -rotDeg.z);
    rel = rotateAroundAxis(rel, 'y', -rotDeg.y);
    rel = rotateAroundAxis(rel, 'x', -rotDeg.x);
  }
  const sx = scale?.x ?? 1;
  const sy = scale?.y ?? 1;
  const sz = scale?.z ?? 1;
  return {
    x: pivotMm.x + (Math.abs(sx) > 1e-9 ? rel.x / sx : rel.x),
    y: pivotMm.y + (Math.abs(sy) > 1e-9 ? rel.y / sy : rel.y),
    z: pivotMm.z + (Math.abs(sz) > 1e-9 ? rel.z / sz : rel.z),
  };
}
