import type { CameraState, Vec3 } from '@3da/core';
import { cameraBasis, type PlaneFrame } from './project';
import { isCubeFace, type CubeFace, type NamedView } from './views';

export type SnapTempGridState = {
  readonly view: NamedView;
  readonly frame: PlaneFrame;
};

const FACE_TEMP_FRAMES: Readonly<Record<CubeFace, PlaneFrame>> = {
  top: {
    origin: { x: 0, y: 0, z: 0 },
    normal: { x: 0, y: 0, z: 1 },
    xAxis: { x: 1, y: 0, z: 0 },
    yAxis: { x: 0, y: 1, z: 0 },
  },
  bottom: {
    origin: { x: 0, y: 0, z: 0 },
    normal: { x: 0, y: 0, z: -1 },
    xAxis: { x: 1, y: 0, z: 0 },
    yAxis: { x: 0, y: -1, z: 0 },
  },
  front: {
    origin: { x: 0, y: 0, z: 0 },
    normal: { x: 0, y: -1, z: 0 },
    xAxis: { x: 1, y: 0, z: 0 },
    yAxis: { x: 0, y: 0, z: 1 },
  },
  back: {
    origin: { x: 0, y: 0, z: 0 },
    normal: { x: 0, y: 1, z: 0 },
    xAxis: { x: -1, y: 0, z: 0 },
    yAxis: { x: 0, y: 0, z: 1 },
  },
  right: {
    origin: { x: 0, y: 0, z: 0 },
    normal: { x: 1, y: 0, z: 0 },
    xAxis: { x: 0, y: 1, z: 0 },
    yAxis: { x: 0, y: 0, z: 1 },
  },
  left: {
    origin: { x: 0, y: 0, z: 0 },
    normal: { x: -1, y: 0, z: 0 },
    xAxis: { x: 0, y: -1, z: 0 },
    yAxis: { x: 0, y: 0, z: 1 },
  },
};

const DEFAULT_SNAP_ALIGN_COS = Math.cos((0.5 * Math.PI) / 180);

/** Unit direction vector pointing from `camera.target` toward `camera.position`. */
export function cameraFromDir(camera: CameraState): Vec3 {
  const dx = camera.position.x - camera.target.x;
  const dy = camera.position.y - camera.target.y;
  const dz = camera.position.z - camera.target.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-9) return { x: 0, y: 0, z: 1 };
  return { x: dx / len, y: dy / len, z: dz / len };
}

/**
 * True while the camera direction matches the snapped view's expected direction (within `0.5°`).
 * Invariant under pan and zoom; returns false as soon as the camera orbits off the snapped view.
 */
export function isCameraAlignedWithSnap(
  camera: CameraState,
  expectedFromDir: Vec3,
  cosTol = DEFAULT_SNAP_ALIGN_COS,
): boolean {
  const from = cameraFromDir(camera);
  const len = Math.hypot(expectedFromDir.x, expectedFromDir.y, expectedFromDir.z) || 1;
  const dot =
    (from.x * expectedFromDir.x + from.y * expectedFromDir.y + from.z * expectedFromDir.z) / len;
  return dot >= cosTol;
}

/**
 * Builds the temporary reference grid plane for any View Cube snap:
 * orthogonal world planes through `(0, 0, 0)` for the 6 face views, and a camera-perpendicular
 * plane through `camera.target` for all 12 edge views and 8 corner views.
 */
export function buildSnapTempGrid(view: NamedView, camera: CameraState): SnapTempGridState {
  if (isCubeFace(view)) {
    return { view, frame: FACE_TEMP_FRAMES[view] };
  }
  const basis = cameraBasis(camera);
  return {
    view,
    frame: {
      origin: { x: camera.target.x, y: camera.target.y, z: camera.target.z },
      normal: { x: -basis.look.x, y: -basis.look.y, z: -basis.look.z },
      xAxis: basis.right,
      yAxis: basis.up,
    },
  };
}
