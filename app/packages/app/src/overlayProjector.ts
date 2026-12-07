import type { CameraState, Point2D, Vec2Mm, Vec3 } from '@3da/core';
import type { ViewportRect } from '@3da/ui';
import {
  XY_PLANE_FRAME,
  cameraBasis,
  sketchToWorld,
  type PlaneFrame,
} from '../../features/view-cube/src/index';
import { projectSketchToCanvas } from './sketchProjection';

const MIN_CAMERA_DEPTH_MM = 0.1;

export type OverlayProjectorInput = {
  readonly viewport: ViewportRect;
  readonly camera: CameraState;
  readonly planeFrame?: PlaneFrame | undefined;
};

export type OverlayProjector = {
  readonly toScreen: (ptMm: Vec2Mm) => Point2D;
  readonly isInFrontOfCamera: (ptMm: Vec2Mm) => boolean;
  readonly isOnScreen: (ptMm: Vec2Mm) => boolean;
  readonly projectAnchor: (ptMm: Vec2Mm) => Point2D | null;
};

function dotVec(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/**
 * Plane-aware overlay projector wrapping `projectSketchToCanvas`.
 * Keeps the sketch-normal ortho XY fast path pixel-identical and hides off-canvas or
 * behind-camera anchors instead of clamping them.
 */
export function createOverlayProjector(input: OverlayProjectorInput): OverlayProjector {
  const frame = input.planeFrame ?? XY_PLANE_FRAME;
  const basis = cameraBasis(input.camera);

  const toScreen = (ptMm: Vec2Mm): Point2D =>
    projectSketchToCanvas(ptMm, input.viewport, input.camera, frame);

  const isInFrontOfCamera = (ptMm: Vec2Mm): boolean => {
    const world = sketchToWorld(ptMm, frame);
    const depth = dotVec(
      {
        x: world.x - input.camera.position.x,
        y: world.y - input.camera.position.y,
        z: world.z - input.camera.position.z,
      },
      basis.look,
    );
    if (!Number.isFinite(depth)) {
      return false;
    }
    return input.camera.projection === 'orthographic' ? true : depth > MIN_CAMERA_DEPTH_MM;
  };

  const isWithinViewport = (posPx: Point2D): boolean =>
    Number.isFinite(posPx.x) &&
    Number.isFinite(posPx.y) &&
    posPx.x >= 0 &&
    posPx.x <= input.viewport.width &&
    posPx.y >= 0 &&
    posPx.y <= input.viewport.height;

  const projectAnchor = (ptMm: Vec2Mm): Point2D | null => {
    if (!isInFrontOfCamera(ptMm)) {
      return null;
    }
    const posPx = toScreen(ptMm);
    return isWithinViewport(posPx) ? posPx : null;
  };

  const isOnScreen = (ptMm: Vec2Mm): boolean => projectAnchor(ptMm) !== null;

  return { toScreen, isInFrontOfCamera, isOnScreen, projectAnchor };
}
