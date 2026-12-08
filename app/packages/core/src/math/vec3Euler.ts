import type { Vec3, Vec3Mm } from '../document/types';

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
  const rel = {
    x: point.x - pivotMm.x,
    y: point.y - pivotMm.y,
    z: point.z - pivotMm.z,
  };
  const rotated = rotDeg ? rotateVec3EulerDeg(rel, rotDeg) : rel;
  return {
    x: pivotMm.x + rotated.x + deltaMm.x,
    y: pivotMm.y + rotated.y + deltaMm.y,
    z: pivotMm.z + rotated.z + deltaMm.z,
  };
}
