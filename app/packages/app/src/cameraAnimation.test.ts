import { createDefaultCamera, type CameraState } from '@3da/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SNAP_DURATION_MS,
  cameraForNamedView,
  easeCameraSnap,
  interpolateCamera,
} from '../../features/view-cube/src/index';
import { animateCameraTo, cancelCameraAnimation, jumpCameraTo } from './cameraAnimation';
import type { AppRuntime } from './runtime';

function fakeRuntime(start: CameraState): { runtime: AppRuntime; writes: CameraState[] } {
  let camera = start;
  const writes: CameraState[] = [];
  const runtime = {
    store: {
      getCamera: () => camera,
      setCamera: (next: CameraState) => {
        camera = next;
        writes.push(next);
      },
    },
  } as unknown as AppRuntime;
  return { runtime, writes };
}

function resetGlobals(): void {
  cancelCameraAnimation();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
}

describe('camera snap animation and interpolation', () => {
  afterEach(resetGlobals);

  it('interpolates along eased 200 ms arc, handles reduced motion, and cancels on direct jump', () => {
    const top = createDefaultCamera();
    const front = cameraForNamedView('front', top.target, 200, top.projection, top.zoom);

    // 1. interpolateCamera at t=0, t=1, mid-arc, easeCameraSnap, SNAP_DURATION_MS
    const a = interpolateCamera(top, front, 0);
    const b = interpolateCamera(top, front, 1);
    expect(a.position).toEqual(top.position);
    expect(a.target).toEqual(top.target);
    expect(b.position.x).toBeCloseTo(front.position.x, 4);
    expect(b.position.y).toBeCloseTo(front.position.y, 4);
    expect(b.position.z).toBeCloseTo(front.position.z, 4);
    expect(b.projection).toBe(front.projection);

    const mid = interpolateCamera(top, front, easeCameraSnap(0.5));
    expect(mid.position).not.toEqual(top.position);
    expect(mid.position).not.toEqual(front.position);
    const dist = Math.hypot(
      mid.position.x - mid.target.x,
      mid.position.y - mid.target.y,
      mid.position.z - mid.target.z,
    );
    expect(dist).toBeGreaterThan(150);
    expect(mid.projection).toBe(top.projection);

    expect(easeCameraSnap(0)).toBe(0);
    expect(easeCameraSnap(1)).toBe(1);
    expect(easeCameraSnap(0.25)).toBeGreaterThan(0.25);
    expect(easeCameraSnap(0.5)).toBeCloseTo(0.875, 6);
    expect(easeCameraSnap(0.75)).toBeGreaterThan(0.75);
    expect(easeCameraSnap(-1)).toBe(0);
    expect(easeCameraSnap(2)).toBe(1);
    let previous = 0;
    for (let i = 1; i <= 20; i += 1) {
      const value = easeCameraSnap(i / 20);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
    expect(easeCameraSnap(0.1)).toBeGreaterThan(1 - easeCameraSnap(0.9));
    expect(SNAP_DURATION_MS).toBe(200);

    // 2. Reduced motion jumps straight to target
    const framesReduced: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      framesReduced.push(cb);
      return framesReduced.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q === '(prefers-reduced-motion: reduce)',
    }));
    const hReduced = fakeRuntime(top);
    animateCameraTo(hReduced.runtime, front);
    expect(framesReduced).toHaveLength(0);
    expect(hReduced.writes).toEqual([front]);
    resetGlobals();

    // 3. Tweens over frames and settles at 200 ms
    const framesTween: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      framesTween.push(cb);
      return framesTween.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const now = 1000;
    vi.spyOn(performance, 'now').mockReturnValue(now);
    const hTween = fakeRuntime(top);
    animateCameraTo(hTween.runtime, front);
    expect(hTween.writes).toHaveLength(0);
    framesTween.shift()?.(now + 100);
    expect(hTween.writes).toHaveLength(1);
    expect(hTween.writes[0]).not.toEqual(front);
    framesTween.shift()?.(now + 200);
    expect(hTween.writes.at(-1)?.position.x).toBeCloseTo(front.position.x, 4);
    expect(hTween.writes.at(-1)?.position.y).toBeCloseTo(front.position.y, 4);
    expect(hTween.writes.at(-1)?.position.z).toBeCloseTo(front.position.z, 4);
    expect(framesTween).toHaveLength(0);
    resetGlobals();

    // 4. Direct jump stops an in-flight snap
    const framesJump: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      framesJump.push(cb);
      return framesJump.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    const hJump = fakeRuntime(top);
    animateCameraTo(hJump.runtime, front);
    jumpCameraTo(hJump.runtime, top);
    for (const frame of framesJump.splice(0)) frame(1100);
    expect(hJump.writes).toEqual([top]);
  });
});
