import { createDefaultCamera, type CameraState } from '@3da/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cameraForNamedView } from '../../features/view-cube/src/index';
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

describe('camera snap animation', () => {
  afterEach(() => {
    cancelCameraAnimation();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('jumps straight to the target when reduced motion is on', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q === '(prefers-reduced-motion: reduce)',
    }));
    const start = createDefaultCamera();
    const target = cameraForNamedView('front', start.target, 200, start.projection, start.zoom);
    const { runtime, writes } = fakeRuntime(start);
    animateCameraTo(runtime, target);
    expect(frames).toHaveLength(0);
    expect(writes).toEqual([target]);
  });

  it('tweens over frames when reduced motion is off and settles exactly at 200 ms', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const now = 1000; // whole numbers: (now + 200) - now is exactly 200
    vi.spyOn(performance, 'now').mockReturnValue(now);
    const start = createDefaultCamera();
    const target = cameraForNamedView('front', start.target, 200, start.projection, start.zoom);
    const { runtime, writes } = fakeRuntime(start);
    animateCameraTo(runtime, target);
    expect(writes).toHaveLength(0);
    frames.shift()?.(now + 100);
    expect(writes).toHaveLength(1);
    expect(writes[0]).not.toEqual(target);
    frames.shift()?.(now + 200);
    expect(writes.at(-1)?.position.x).toBeCloseTo(target.position.x, 4);
    expect(writes.at(-1)?.position.y).toBeCloseTo(target.position.y, 4);
    expect(writes.at(-1)?.position.z).toBeCloseTo(target.position.z, 4);
    expect(frames).toHaveLength(0);
  });

  it('a direct jump (mode switch) stops an in-flight snap so the snap cannot overwrite it', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    const start = createDefaultCamera();
    const front = cameraForNamedView('front', start.target, 200, start.projection, start.zoom);
    const top = cameraForNamedView('top', start.target, 200, start.projection, start.zoom);
    const { runtime, writes } = fakeRuntime(start);
    animateCameraTo(runtime, front);
    jumpCameraTo(runtime, top);
    for (const frame of frames.splice(0)) frame(1100);
    expect(writes).toEqual([top]);
  });
});
