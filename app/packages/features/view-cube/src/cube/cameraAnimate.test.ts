import { createDefaultCamera } from '@3da/core';
import { describe, expect, it } from 'vitest';
import { cameraForNamedView } from './views';
import { SNAP_DURATION_MS, easeCameraSnap, interpolateCamera } from './cameraAnimate';

describe('interpolateCamera', () => {
  const top = createDefaultCamera();
  const front = cameraForNamedView('front', top.target, 200, top.projection, top.zoom);

  it('returns the start camera at t=0 and the end camera at t=1', () => {
    const a = interpolateCamera(top, front, 0);
    const b = interpolateCamera(top, front, 1);
    expect(a.position).toEqual(top.position);
    expect(a.target).toEqual(top.target);
    expect(b.position.x).toBeCloseTo(front.position.x, 4);
    expect(b.position.y).toBeCloseTo(front.position.y, 4);
    expect(b.position.z).toBeCloseTo(front.position.z, 4);
    expect(b.projection).toBe(front.projection);
  });

  it('moves along an arc (not through the target) at mid-snap', () => {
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
  });

  it('eases out: fast start, gentle settle, monotonic, clamped', () => {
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
    // Ease-out: the first tenth covers more ground than the last tenth.
    expect(easeCameraSnap(0.1)).toBeGreaterThan(1 - easeCameraSnap(0.9));
  });

  it('snaps over 200 ms', () => {
    expect(SNAP_DURATION_MS).toBe(200);
  });
});
