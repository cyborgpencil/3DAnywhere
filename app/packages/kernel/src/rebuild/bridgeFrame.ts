import type { Vec2Mm, Vec3, Vec3Mm } from '@3da/core';

/** Minimum center-to-center distance (mm) allowed between the two Bridge nodes. */
export const MIN_BRIDGE_LENGTH_MM = 0.1;

/** End extension (mm) applied at each node end for Join bridges to guarantee manifold fuse on tilted faces. */
export const JOIN_END_EXTENSION_MM = 0.5;

/** Orthonormal 3D frame and span endpoints computed for a Bridge between two nodes. */
export type BridgeFrame = {
  readonly axis: Vec3;
  readonly right: Vec3;
  readonly up: Vec3;
  readonly distanceMm: number;
  readonly startMm: Vec3Mm;
  readonly endMm: Vec3Mm;
  readonly spanMm: number;
};

const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const scale = (v: Vec3, s: number): Vec3 => ({ x: v.x * s, y: v.y * s, z: v.z * s });
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const norm = (v: Vec3, eps = 1e-6): Vec3 | null => {
  const l = Math.hypot(v.x, v.y, v.z);
  return l > eps ? { x: v.x / l, y: v.y / l, z: v.z / l } : null;
};
const perp = (v: Vec3, u: Vec3) => norm(sub(v, scale(u, dot(v, u))));

function rotAxis(v: Vec3, k: Vec3, rad: number): Vec3 {
  if (Math.abs(rad) < 1e-9) return v;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const kv = cross(k, v);
  const d = dot(k, v) * (1 - c);
  return {
    x: v.x * c + kv.x * s + k.x * d,
    y: v.y * c + kv.y * s + k.y * d,
    z: v.z * c + kv.z * s + k.z * d,
  };
}

/**
 * Computes the Bridge coordinate frame and span endpoints between `pointA` and `pointB`.
 * Supports independent end extensions (`endExtensionMm` at `pointA`, `endExtensionBMm` at `pointB`).
 * Returns `null` when nodes are closer than `MIN_BRIDGE_LENGTH_MM`.
 */
export function computeBridgeFrame(
  pointA: Vec3Mm,
  pointB: Vec3Mm,
  nodeANormal: Vec3,
  rotationDeg = 0,
  endExtensionMm = 0,
  endExtensionBMm?: number,
): BridgeFrame | null {
  const delta = sub(pointB, pointA);
  const distanceMm = Math.hypot(delta.x, delta.y, delta.z);
  if (!Number.isFinite(distanceMm) || distanceMm < MIN_BRIDGE_LENGTH_MM) return null;
  const axis = scale(delta, 1 / distanceMm);
  const upBase = perp(nodeANormal, axis) ??
    perp({ x: 0, y: 0, z: 1 }, axis) ??
    perp({ x: 1, y: 0, z: 0 }, axis) ?? { x: 0, y: 1, z: 0 };
  const rightBase = norm(cross(upBase, axis)) ?? { x: 1, y: 0, z: 0 };
  const alignedUp = norm(cross(axis, rightBase)) ?? upBase;
  const rad = (Number.isFinite(rotationDeg) ? rotationDeg : 0) * (Math.PI / 180);
  const extA = Math.max(0, Number.isFinite(endExtensionMm) ? endExtensionMm : 0);
  const rawExtB = endExtensionBMm ?? endExtensionMm;
  const extB = Math.max(0, Number.isFinite(rawExtB) ? rawExtB : 0);
  return {
    axis,
    right: rotAxis(rightBase, axis, rad),
    up: rotAxis(alignedUp, axis, rad),
    distanceMm,
    startMm: add(pointA, scale(axis, -extA)),
    endMm: add(pointB, scale(axis, extB)),
    spanMm: distanceMm + extA + extB,
  };
}

/** Shifts a 2D closed polygon loop so its bounding-box center sits at `(0, 0)` (G6). */
export function centerLoopAtOrigin(points: readonly Vec2Mm[]): Vec2Mm[] {
  if (points.length === 0) return [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const pt of points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  return points.map((pt) => ({ x: pt.x - cx, y: pt.y - cy }));
}
