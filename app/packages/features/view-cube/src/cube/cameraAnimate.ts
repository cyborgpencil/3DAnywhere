import type { CameraState, Vec3 } from '@3da/core';

/** Named-view / Look-at snap length (250 ms, instant under prefers-reduced-motion). */
export const SNAP_DURATION_MS = 250;

function length(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

function normalize(v: Vec3): Vec3 {
  const len = length(v);
  if (len < 1e-9) {
    return { x: 0, y: 0, z: 1 };
  }
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function scale(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec(a: Vec3, b: Vec3, t: number): Vec3 {
  return { x: lerpNum(a.x, b.x, t), y: lerpNum(a.y, b.y, t), z: lerpNum(a.z, b.z, t) };
}

function slerp(a: Vec3, b: Vec3, t: number): Vec3 {
  const na = normalize(a);
  const nb = normalize(b);
  const d = Math.min(1, Math.max(-1, dot(na, nb)));
  if (d > 0.9995) {
    return normalize(lerpVec(na, nb, t));
  }
  if (d < -0.9995) {
    const axis = Math.abs(na.x) < 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
    const midDir = normalize({
      x: na.y * axis.z - na.z * axis.y,
      y: na.z * axis.x - na.x * axis.z,
      z: na.x * axis.y - na.y * axis.x,
    });
    const halfway = t <= 0.5 ? t * 2 : (t - 0.5) * 2;
    if (t <= 0.5) {
      return slerpUnit(na, midDir, halfway, 0);
    }
    const cos = Math.min(1, Math.max(-1, dot(midDir, nb)));
    return slerpUnit(midDir, nb, halfway, cos);
  }
  return slerpUnit(na, nb, t, d);
}

function slerpUnit(na: Vec3, nb: Vec3, t: number, cos: number): Vec3 {
  const omega = Math.acos(cos);
  const sin = Math.sin(omega);
  if (sin < 1e-6) {
    return normalize(lerpVec(na, nb, t));
  }
  const s0 = Math.sin((1 - t) * omega) / sin;
  const s1 = Math.sin(t * omega) / sin;
  return { x: s0 * na.x + s1 * nb.x, y: s0 * na.y + s1 * nb.y, z: s0 * na.z + s1 * nb.z };
}

/** Ease-out cubic, 0..1: fast start, gentle settle. */
export function easeCameraSnap(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return 1 - (1 - x) ** 3;
}

/** Interpolates two cameras on a sphere around the moving target. t is 0..1 (already eased if desired). */
export function interpolateCamera(from: CameraState, to: CameraState, t: number): CameraState {
  const u = Math.min(1, Math.max(0, t));
  const target = lerpVec(from.target, to.target, u);
  const fromDir = sub(from.position, from.target);
  const toDir = sub(to.position, to.target);
  const fromDist = Math.max(length(fromDir), 1);
  const toDist = Math.max(length(toDir), 1);
  const dir = slerp(fromDir, toDir, u);
  const position = add(target, scale(dir, lerpNum(fromDist, toDist, u)));
  return {
    position,
    target,
    up: normalize(lerpVec(from.up, to.up, u)),
    projection: u < 1 ? from.projection : to.projection,
    zoom: lerpNum(from.zoom, to.zoom, u),
  };
}
