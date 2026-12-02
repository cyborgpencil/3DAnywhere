import type { NodeId, PlaneNode, ProjectDocument, Vec2Mm, Vec3, Vec3Mm } from '@3da/core';

export const ZERO_VEC3: Vec3Mm = { x: 0, y: 0, z: 0 };

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function normalize(v: Vec3): Vec3 {
  const length = Math.hypot(v.x, v.y, v.z);
  return length > 1e-12 ? { x: v.x / length, y: v.y / length, z: v.z / length } : v;
}

/** In-plane axes of a plane node (`y = normalize(cross(normal, x))`, as the sketch frame uses). */
export function planeAxes(plane: Pick<PlaneNode, 'normal' | 'xAxis'>): {
  readonly x: Vec3;
  readonly y: Vec3;
} {
  const n = plane.normal;
  const x = normalize(plane.xAxis);
  const y = normalize({
    x: n.y * x.z - n.z * x.y,
    y: n.z * x.x - n.x * x.z,
    z: n.x * x.y - n.y * x.x,
  });
  return { x, y };
}

export function isZeroDelta(delta: Vec3Mm): boolean {
  return Math.abs(delta.x) < 1e-9 && Math.abs(delta.y) < 1e-9 && Math.abs(delta.z) < 1e-9;
}

export function sketchPlane(doc: ProjectDocument, sketchId: NodeId): PlaneNode | null {
  const sketch = doc.nodes[sketchId];
  if (sketch?.kind !== 'sketch') return null;
  const plane = doc.nodes[sketch.planeId];
  return plane?.kind === 'plane' ? plane : null;
}

/** World vector to the sketch plane's own X / Y components (the out-of-plane part is dropped). */
export function worldToPlaneDelta(plane: PlaneNode, delta: Vec3Mm): Vec2Mm {
  const axes = planeAxes(plane);
  return { x: dot(delta, axes.x), y: dot(delta, axes.y) };
}

/** Sketch-plane X / Y typed in the panel to the world vector `applyMoveDelta` takes. */
export function planeToWorldDelta(plane: PlaneNode, local: Vec2Mm): Vec3Mm {
  const axes = planeAxes(plane);
  return {
    x: local.x * axes.x.x + local.y * axes.y.x,
    y: local.x * axes.x.y + local.y * axes.y.y,
    z: local.x * axes.x.z + local.y * axes.y.z,
  };
}

/** Component of a world vector along a plane's normal (what an offset of the plane would be). */
export function normalComponent(plane: Pick<PlaneNode, 'normal'>, delta: Vec3Mm): number {
  return dot(delta, normalize(plane.normal));
}
