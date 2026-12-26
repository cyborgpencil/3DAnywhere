import type { CameraState, DocumentBlueprintView, Vec3 } from '@3da/core';

function normalize(v: Vec3, fallback: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (!Number.isFinite(len) || len < 1e-9) return fallback;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/** Reads the independent box view (direction toward the viewer, up, zoom) from the main camera. */
export function blueprintViewFromCamera(camera: CameraState): DocumentBlueprintView {
  const dir = normalize(
    {
      x: camera.position.x - camera.target.x,
      y: camera.position.y - camera.target.y,
      z: camera.position.z - camera.target.z,
    },
    { x: 0, y: 0, z: 1 },
  );
  return {
    dir,
    up: normalize(camera.up, { x: 0, y: 0, z: 1 }),
    zoom: Number.isFinite(camera.zoom) && camera.zoom > 0 ? camera.zoom : 1,
  };
}

/**
 * Moves the main camera to a box view: same target and distance, direction/up/zoom from the box.
 * This is how selecting a box snaps the main ViewCube to that box's current view.
 */
export function cameraFromBlueprintView(
  camera: CameraState,
  view: DocumentBlueprintView,
): CameraState {
  const dist = Math.max(
    Math.hypot(
      camera.position.x - camera.target.x,
      camera.position.y - camera.target.y,
      camera.position.z - camera.target.z,
    ),
    1,
  );
  const dir = normalize(view.dir, { x: 0, y: 0, z: 1 });
  return {
    ...camera,
    position: {
      x: camera.target.x + dir.x * dist,
      y: camera.target.y + dir.y * dist,
      z: camera.target.z + dir.z * dist,
    },
    up: normalize(view.up, { x: 0, y: 0, z: 1 }),
    zoom: view.zoom,
  };
}

/** True when two box views describe the same orientation and zoom (within a small tolerance). */
export function blueprintViewsEqual(a: DocumentBlueprintView, b: DocumentBlueprintView): boolean {
  const close = (x: number, y: number): boolean => Math.abs(x - y) < 1e-6;
  return (
    close(a.dir.x, b.dir.x) &&
    close(a.dir.y, b.dir.y) &&
    close(a.dir.z, b.dir.z) &&
    close(a.up.x, b.up.x) &&
    close(a.up.y, b.up.y) &&
    close(a.up.z, b.up.z) &&
    close(a.zoom, b.zoom)
  );
}
