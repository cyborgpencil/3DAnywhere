import type { CameraState, Point2D } from '@3da/core';
import type { WorkRay3D } from '../../../features/sketch-3d/src/index';
import { DEFAULT_PROJECT_PX_PER_MM, cameraBasis } from '../../../features/view-cube/src/index';

const MIN_ZOOM = 0.1;
const PERSPECTIVE_FOV_DEG = 50;

/** Computes the world-space 3D ray through a canvas CSS-pixel point using the exact viewport camera. */
export function screenPointToWorldRay(
  ptPx: Point2D,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
  basePxPerMm = DEFAULT_PROJECT_PX_PER_MM,
): WorkRay3D {
  const originX = Math.floor(viewport.width / 2);
  const originY = Math.floor(viewport.height / 2);
  const basis = cameraBasis(camera);
  if (camera.projection === 'orthographic') {
    const pxPerMm = basePxPerMm * Math.max(camera.zoom, MIN_ZOOM);
    const sx = (ptPx.x - originX) / pxPerMm;
    const sy = (originY - ptPx.y) / pxPerMm;
    return {
      origin: {
        x: camera.target.x + basis.right.x * sx + basis.up.x * sy,
        y: camera.target.y + basis.right.y * sx + basis.up.y * sy,
        z: camera.target.z + basis.right.z * sx + basis.up.z * sy,
      },
      dir: basis.look,
    };
  }
  const dx = camera.position.x - camera.target.x;
  const dy = camera.position.y - camera.target.y;
  const dz = camera.position.z - camera.target.z;
  const dist = Math.max(Math.hypot(dx, dy, dz), 1);
  const halfH =
    (dist * Math.tan(((PERSPECTIVE_FOV_DEG / 2) * Math.PI) / 180)) /
    Math.max(camera.zoom, MIN_ZOOM);
  const halfW = halfH * (viewport.width / Math.max(viewport.height, 1));
  const ndcX = (ptPx.x - originX) / Math.max(viewport.width / 2, 1);
  const ndcY = (originY - ptPx.y) / Math.max(viewport.height / 2, 1);
  const rx = basis.look.x + (basis.right.x * ndcX * halfW + basis.up.x * ndcY * halfH) / dist;
  const ry = basis.look.y + (basis.right.y * ndcX * halfW + basis.up.y * ndcY * halfH) / dist;
  const rz = basis.look.z + (basis.right.z * ndcX * halfW + basis.up.z * ndcY * halfH) / dist;
  const len = Math.max(Math.hypot(rx, ry, rz), 1e-9);
  return {
    origin: camera.position,
    dir: { x: rx / len, y: ry / len, z: rz / len },
  };
}
