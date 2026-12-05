import { orbitCameraWithPointer, type CameraState } from '@3da/core';

/**
 * Cube drag in radians per screen pixel: one over the cube's on-screen half size (36 px), so
 * the point of the cube under the pointer follows the hand like grabbing a real cube.
 */
export const CUBE_GRAB_RAD_PER_PX = 1 / 36;

/**
 * Orbits the camera for a drag on the view cube so the cube turns with the hand. The canvas
 * orbit uses the same turn (`orbitCameraWithPointer`) at a slower rate, so both agree.
 */
export function cubeGrabOrbit(
  camera: CameraState,
  delta: { readonly x: number; readonly y: number },
  radPerPx: number = CUBE_GRAB_RAD_PER_PX,
): CameraState {
  return orbitCameraWithPointer(camera, delta, radPerPx);
}
