import type { CameraProjection, CameraState } from '@3da/core';
import { zoomForMatchedFraming } from './project';
import { cameraDistance, cameraForNamedView, type CubeFace } from './views';

type ViewportPx = { readonly width: number; readonly height: number };

function zoomFor(
  camera: CameraState,
  projection: CameraProjection,
  viewport: ViewportPx | undefined,
): number {
  if (!viewport) return camera.zoom;
  return zoomForMatchedFraming(camera, projection, viewport);
}

function withProjection(
  camera: CameraState,
  projection: CameraProjection,
  viewport: ViewportPx | undefined,
): CameraState {
  if (camera.projection === projection) return camera;
  return { ...camera, projection, zoom: zoomFor(camera, projection, viewport) };
}

export const FACE_DISPLAY_NAMES: Readonly<Record<CubeFace, string>> = {
  front: 'Front',
  back: 'Back',
  left: 'Left',
  right: 'Right',
  top: 'Top',
  bottom: 'Bottom',
};

/** Returns the human-readable face name shown in the locked status pill. */
export function formatLockedFaceName(face: CubeFace): string {
  return FACE_DISPLAY_NAMES[face];
}

export type ViewLockTransition = {
  readonly camera: CameraState;
  readonly lockedFace: CubeFace | null;
  readonly animated: boolean;
};

/**
 * Transitions camera and lock state on a cube face tap/click:
 * tapping the already-locked face unlocks; tapping any other face snaps to it in Ortho and locks.
 */
export function applyFaceTapLock(
  camera: CameraState,
  currentLock: CubeFace | null,
  face: CubeFace,
  viewport?: ViewportPx,
): ViewLockTransition {
  if (currentLock === face) {
    return {
      camera,
      lockedFace: null,
      animated: false,
    };
  }
  const named = cameraForNamedView(
    face,
    camera.target,
    cameraDistance(camera),
    'orthographic',
    camera.zoom,
  );
  const zoom =
    camera.projection === 'orthographic' ? camera.zoom : zoomFor(camera, 'orthographic', viewport);
  return {
    camera: { ...named, zoom },
    lockedFace: face,
    animated: true,
  };
}

/** Transitions camera and lock state when projection is set explicitly (Persp unlocks; Ortho keeps lock). */
export function applyProjectionChangeLock(
  camera: CameraState,
  currentLock: CubeFace | null,
  projection: CameraProjection,
  viewport?: ViewportPx,
): ViewLockTransition {
  return {
    camera: withProjection(camera, projection, viewport),
    lockedFace: projection === 'perspective' ? null : currentLock,
    animated: false,
  };
}

/** Transitions camera and lock state when projection is toggled. */
export function applyToggleProjectionLock(
  camera: CameraState,
  currentLock: CubeFace | null,
  viewport?: ViewportPx,
): ViewLockTransition {
  const projection: CameraProjection =
    camera.projection === 'orthographic' ? 'perspective' : 'orthographic';
  const nextCamera = withProjection(camera, projection, viewport);
  return {
    camera: nextCamera,
    lockedFace: nextCamera.projection === 'perspective' ? null : currentLock,
    animated: false,
  };
}
