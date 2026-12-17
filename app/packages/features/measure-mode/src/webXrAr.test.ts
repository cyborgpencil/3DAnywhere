import { describe, expect, it, vi } from 'vitest';
import {
  arDeltaMm,
  arDistanceMm,
  createWebXrMeasureSession,
  probeWebXrArSupport,
  type LiveArReading,
  type XrFrameLike,
  type XrSystemLike,
} from './webXrAr';

describe('webXrAr', () => {
  it('probes WebXR support gracefully when missing or unsupported', async () => {
    const missing = await probeWebXrArSupport(null);
    expect(missing.status).toBe('unavailable');

    const unsupported = await probeWebXrArSupport({
      isSessionSupported: () => Promise.resolve(false),
      requestSession: vi.fn(),
    });
    expect(unsupported.status).toBe('unsupported');

    const supported = await probeWebXrArSupport({
      isSessionSupported: (m) => Promise.resolve(m === 'immersive-ar'),
      requestSession: vi.fn(),
    });
    expect(supported.status).toBe('supported');
  });

  it('computes 3D distance and horizontal/vertical deltas in mm', () => {
    const d = arDistanceMm({ x: 0, y: 0, z: 0 }, { x: 0.03, y: 0.04, z: 0 });
    expect(d).toBeCloseTo(50, 4);
    const delta = arDeltaMm({ x: 0.1, y: 0.2, z: 0.1 }, { x: 0.13, y: 0.25, z: 0.14 });
    expect(delta.horizMm).toBeCloseTo(50, 4);
    expect(delta.vertMm).toBeCloseTo(50, 4);
  });

  it('drives a mocked hit-test AR session from reticle lock through two taps to a reading', async () => {
    const frameHolder: { cb: ((t: number, f: XrFrameLike) => void) | null } = { cb: null };
    const ended = vi.fn(() => Promise.resolve());
    const xr: XrSystemLike = {
      isSessionSupported: () => Promise.resolve(true),
      requestSession: () =>
        Promise.resolve({
          requestReferenceSpace: (type) => Promise.resolve({ type }),
          requestHitTestSource: () => Promise.resolve({ cancel: vi.fn() }),
          requestAnimationFrame: (cb) => {
            frameHolder.cb = cb;
            return 1;
          },
          cancelAnimationFrame: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          end: ended,
        }),
    };

    const readings: LiveArReading[] = [];
    const onEnd = vi.fn();
    const ctrl = await createWebXrMeasureSession(xr, {
      onReticle: vi.fn(),
      onPendingPoint: vi.fn(),
      onReading: (r) => readings.push(r),
      onStatus: vi.fn(),
      onEnd,
    });
    expect(ctrl).not.toBeNull();
    expect(frameHolder.cb).not.toBeNull();

    // First frame at (0, 0, -0.5)
    frameHolder.cb?.(0, {
      getHitTestResults: () => [
        { getPose: () => ({ transform: { position: { x: 0, y: 0, z: -0.5 } } }) },
      ],
    });
    expect(ctrl?.placePoint()).toBe(true);
    expect(readings).toHaveLength(0);

    // Second frame at (0.125, 0, -0.5) -> 125.0 mm
    frameHolder.cb?.(16, {
      getHitTestResults: () => [
        { getPose: () => ({ transform: { position: { x: 0.125, y: 0, z: -0.5 } } }) },
      ],
    });
    expect(ctrl?.placePoint()).toBe(true);
    expect(readings).toHaveLength(1);
    expect(readings[0]?.distanceMm).toBeCloseTo(125, 3);

    await ctrl?.stop();
    expect(ended).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});
