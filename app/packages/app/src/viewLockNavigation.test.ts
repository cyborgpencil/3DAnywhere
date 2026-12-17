import { describe, expect, it } from 'vitest';
import type { CameraState } from '@3da/core';
import { createAppRuntime } from './runtime';
import { applyCubeFaceTap, applyOrbitDrag } from './sketchViewCubeHandlers';

function viewDir(cam: CameraState): { x: number; y: number; z: number } {
  const dx = cam.position.x - cam.target.x;
  const dy = cam.position.y - cam.target.y;
  const dz = cam.position.z - cam.target.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  return { x: dx / len, y: dy / len, z: dz / len };
}

describe('locked view navigation and ViewCube unlock', () => {
  it('pans parallel when view-locked and unlocks back to orbit after ViewCube drag', () => {
    const rt = createAppRuntime();
    rt.resetForTest({ deterministicIds: true, withActiveSketch: true });

    applyCubeFaceTap(rt, 'front');
    expect(rt.getLockedFace()).toBe('front');
    const lockedCam = rt.store.getCamera();
    const lockedDir = viewDir(lockedCam);

    // Direct orbit intent while locked pans parallel without changing view direction or unlocking.
    rt.dispatchIntent({
      channel: 'view',
      event: {
        kind: 'orbit',
        delta: { x: 40, y: 20 },
        position: { x: 300, y: 300 },
        modifiers: { shift: false, ctrl: false, alt: false, meta: false },
        timestampMs: 100,
      },
    });
    const afterLockedDrag = rt.store.getCamera();
    expect(rt.getLockedFace()).toBe('front');
    expect(afterLockedDrag.target).not.toEqual(lockedCam.target);
    expect(viewDir(afterLockedDrag).x).toBeCloseTo(lockedDir.x, 5);
    expect(viewDir(afterLockedDrag).y).toBeCloseTo(lockedDir.y, 5);
    expect(viewDir(afterLockedDrag).z).toBeCloseTo(lockedDir.z, 5);
    expect(afterLockedDrag.up).toEqual(lockedCam.up);

    // Rotating via the ViewCube unlocks the view and tilts the viewing direction.
    applyOrbitDrag(rt, { x: 24, y: -16 });
    expect(rt.getLockedFace()).toBeNull();
    const unlockedDir = viewDir(rt.store.getCamera());
    expect(
      Math.hypot(
        unlockedDir.x - lockedDir.x,
        unlockedDir.y - lockedDir.y,
        unlockedDir.z - lockedDir.z,
      ),
    ).toBeGreaterThan(0.05);

    // Subsequent orbit intent resumes regular orbit around target.
    rt.dispatchIntent({
      channel: 'view',
      event: {
        kind: 'orbit',
        delta: { x: 35, y: 15 },
        position: { x: 300, y: 300 },
        modifiers: { shift: false, ctrl: false, alt: false, meta: false },
        timestampMs: 200,
      },
    });
    const afterUnlockedOrbit = viewDir(rt.store.getCamera());
    expect(
      Math.hypot(
        afterUnlockedOrbit.x - unlockedDir.x,
        afterUnlockedOrbit.y - unlockedDir.y,
        afterUnlockedOrbit.z - unlockedDir.z,
      ),
    ).toBeGreaterThan(0.05);

    // Tapping the same face twice directly still toggles lock off.
    applyCubeFaceTap(rt, 'top');
    expect(rt.getLockedFace()).toBe('top');
    applyCubeFaceTap(rt, 'top');
    expect(rt.getLockedFace()).toBeNull();
  });
});
