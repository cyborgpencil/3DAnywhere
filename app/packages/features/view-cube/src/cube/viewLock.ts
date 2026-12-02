import type { CameraProjection, CameraState } from '@3da/core';
import {
  cameraDistance,
  cameraForNamedView,
  setProjection,
  toggleProjection,
  type CubeFace,
} from './views';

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
): ViewLockTransition {
  if (currentLock === face) {
    return {
      camera,
      lockedFace: null,
      animated: false,
    };
  }
  return {
    camera: cameraForNamedView(
      face,
      camera.target,
      cameraDistance(camera),
      'orthographic',
      camera.zoom,
    ),
    lockedFace: face,
    animated: true,
  };
}

/** Transitions camera and lock state when projection is set explicitly (Persp unlocks; Ortho keeps lock). */
export function applyProjectionChangeLock(
  camera: CameraState,
  currentLock: CubeFace | null,
  projection: CameraProjection,
): ViewLockTransition {
  const nextCamera = setProjection(camera, projection);
  return {
    camera: nextCamera,
    lockedFace: projection === 'perspective' ? null : currentLock,
    animated: false,
  };
}

/** Transitions camera and lock state when projection is toggled. */
export function applyToggleProjectionLock(
  camera: CameraState,
  currentLock: CubeFace | null,
): ViewLockTransition {
  const nextCamera = toggleProjection(camera);
  return {
    camera: nextCamera,
    lockedFace: nextCamera.projection === 'perspective' ? null : currentLock,
    animated: false,
  };
}
