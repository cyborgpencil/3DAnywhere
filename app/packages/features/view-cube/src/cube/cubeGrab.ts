import type { CameraState, Vec3 } from '@3da/core';

/**
 * Cube drag in radians per screen pixel: one over the cube's on-screen half size (36 px), so
 * the point of the cube under the pointer follows the hand like grabbing a real cube.
 */
export const CUBE_GRAB_RAD_PER_PX = 1 / 36;

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

function scale(v: Vec3, k: number): Vec3 {
  return { x: v.x * k, y: v.y * k, z: v.z * k };
}

function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function unit(v: Vec3, fallback: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return len < 1e-9 ? fallback : scale(v, 1 / len);
}

/** Rodrigues rotation of `v` about the unit `axis` by `angle` (right-handed). */
function rotate(v: Vec3, axis: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return add(add(scale(v, c), scale(cross(axis, v), s)), scale(axis, dot(axis, v) * (1 - c)));
}

function round(v: Vec3): Vec3 {
  const r = (n: number): number => Math.round(n * 1e6) / 1e6 || 0;
  return { x: r(v.x), y: r(v.y), z: r(v.z) };
}

/**
 * Orbits the camera for a drag on the view cube so the cube turns with the hand: dragging
 * right turns the cube's near face to the right (the left face comes into view), dragging
 * down tips the top toward the viewer. Sideways drags turn about world Z (no roll) unless the
 * view looks along Z, then about the screen's vertical; up/down drags turn about the screen's
 * horizontal. The camera turns the opposite way about the target. Distance, target, zoom and
 * projection are kept.
 */
export function cubeGrabOrbit(
  camera: CameraState,
  delta: { readonly x: number; readonly y: number },
  radPerPx: number = CUBE_GRAB_RAD_PER_PX,
): CameraState {
  const offset: Vec3 = {
    x: camera.position.x - camera.target.x,
    y: camera.position.y - camera.target.y,
    z: camera.position.z - camera.target.z,
  };
  const back = unit(offset, { x: 0, y: 0, z: 1 });
  const look = scale(back, -1);
  let rawRight = cross(look, camera.up);
  if (Math.hypot(rawRight.x, rawRight.y, rawRight.z) < 1e-6) {
    rawRight = cross(look, Math.abs(look.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 0, y: 1, z: 0 });
  }
  const right = unit(rawRight, { x: 1, y: 0, z: 0 });
  const up = unit(cross(right, look), { x: 0, y: 1, z: 0 });
  // Turn about world Z (turntable, no roll) unless the view looks straight down or up Z.
  const yawAxis = Math.abs(up.z) >= 0.3 ? { x: 0, y: 0, z: Math.sign(up.z) } : up;
  const yaw = -delta.x * radPerPx;
  const pitch = -delta.y * radPerPx;
  const turn = (v: Vec3): Vec3 => rotate(rotate(v, yawAxis, yaw), right, pitch);
  const nextOffset = turn(offset);
  const nextBack = unit(nextOffset, back);
  const turnedUp = turn(up);
  const nextUp = unit(add(turnedUp, scale(nextBack, -dot(turnedUp, nextBack))), up);
  return {
    ...camera,
    position: round(add(camera.target, nextOffset)),
    up: round(nextUp),
  };
}
