import type { CameraState } from '@3da/core';
import { OrthographicCamera, PerspectiveCamera, type Camera, type Vector3 } from 'three';

export const WORLD_VIEW_FOV_DEG = 50;

function copyVec(
  target: Vector3,
  src: { readonly x: number; readonly y: number; readonly z: number },
): void {
  target.set(src.x, src.y, src.z);
}

/** Synchronizes a Three.js camera with the app CameraState (ortho frustum or 50° perspective). */
export function syncThreeCamera(
  camera: Camera,
  state: CameraState,
  viewport: { readonly width: number; readonly height: number },
  pxPerMm = 4,
): void {
  const zoom = Math.max(state.zoom, 0.1);
  const aspect = viewport.width / Math.max(viewport.height, 1);
  if (camera instanceof OrthographicCamera) {
    const halfH = viewport.height / 2 / (zoom * pxPerMm);
    const halfW = viewport.width / 2 / (zoom * pxPerMm);
    camera.left = -halfW;
    camera.right = halfW;
    camera.top = halfH;
    camera.bottom = -halfH;
    camera.near = 0.1;
    camera.far = 10_000;
    camera.updateProjectionMatrix();
  } else if (camera instanceof PerspectiveCamera) {
    camera.fov = WORLD_VIEW_FOV_DEG;
    camera.zoom = zoom;
    camera.aspect = aspect;
    camera.near = 0.1;
    camera.far = 10_000;
    camera.updateProjectionMatrix();
  }
  copyVec(camera.position, state.position);
  copyVec(camera.up, state.up);
  camera.lookAt(state.target.x, state.target.y, state.target.z);
}

export function createMatchedThreeCamera(
  state: CameraState,
): OrthographicCamera | PerspectiveCamera {
  return state.projection === 'perspective' ? new PerspectiveCamera() : new OrthographicCamera();
}
