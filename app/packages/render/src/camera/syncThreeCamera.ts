import type { CameraState } from '@3da/core';
import { OrthographicCamera, PerspectiveCamera, type Camera, type Vector3 } from 'three';
import { WORLD_VIEW_FOV_DEG } from './constants';

export { WORLD_VIEW_FOV_DEG } from './constants';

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
  const dist = Math.hypot(
    state.position.x - state.target.x,
    state.position.y - state.target.y,
    state.position.z - state.target.z,
  );
  const near = Math.max(0.01, Math.min(1, Math.max(dist, 1) * 0.002));
  const far = Math.max(50_000, Math.max(dist, 1) * 100);
  if (camera instanceof OrthographicCamera) {
    const halfH = viewport.height / 2 / (zoom * pxPerMm);
    const halfW = viewport.width / 2 / (zoom * pxPerMm);
    camera.left = -halfW;
    camera.right = halfW;
    camera.top = halfH;
    camera.bottom = -halfH;
    // Symmetric near/far prevents solids behind camera.position from clipping on ortho view snaps.
    camera.near = -far;
    camera.far = far;
    camera.updateProjectionMatrix();
  } else if (camera instanceof PerspectiveCamera) {
    camera.fov = WORLD_VIEW_FOV_DEG;
    camera.zoom = zoom;
    camera.aspect = aspect;
    camera.near = near;
    camera.far = far;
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
