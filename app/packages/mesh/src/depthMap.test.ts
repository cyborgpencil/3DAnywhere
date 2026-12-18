import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DEPTH_MAP_SETTINGS,
  computeDepthMapFromRgba,
  computeDepthMapStats,
  depthMapToPreviewRgba,
  resampleDepthMap,
} from './index';

describe('depthMap', () => {
  it('supports luma, channel isolation, invert, blur, and detail boost', () => {
    const w = 6;
    const h = 4;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const p = (y * w + x) * 4;
        rgba[p] = x < 3 ? 255 : 20;
        rgba[p + 1] = 80;
        rgba[p + 2] = x < 3 ? 10 : 240;
        rgba[p + 3] = 255;
      }
    }

    const red = computeDepthMapFromRgba(rgba, w, h, {
      ...DEFAULT_DEPTH_MAP_SETTINGS,
      channel: 'red',
      blurRadiusPx: 0,
      detailBoost: 0,
    });
    expect(red.data[0]).toBeGreaterThan(0.95);
    expect(red.data[5]).toBeLessThan(0.15);

    const blueInv = computeDepthMapFromRgba(rgba, w, h, {
      ...DEFAULT_DEPTH_MAP_SETTINGS,
      channel: 'blue',
      invert: true,
      blurRadiusPx: 0,
      detailBoost: 0,
    });
    expect(blueInv.data[0]).toBeGreaterThan(0.9);
    expect(blueInv.data[5]).toBeLessThan(0.1);

    const blurred = computeDepthMapFromRgba(rgba, w, h, {
      ...DEFAULT_DEPTH_MAP_SETTINGS,
      channel: 'red',
      blurRadiusPx: 2,
      detailBoost: 0.4,
    });
    expect(blurred.data[2]).toBeLessThan(red.data[2] ?? 1);
    const preview = depthMapToPreviewRgba(blurred);
    expect(preview.length).toBe(w * h * 4);
    expect(preview[3]).toBe(255);
  });

  it('composites transparent pixels onto white and resamples smoothly', () => {
    const rgba = Uint8ClampedArray.from([
      0, 0, 0, 0, 0, 0, 0, 255, 255, 255, 255, 255, 128, 128, 128, 255,
    ]);
    const depth = computeDepthMapFromRgba(rgba, 2, 2, {
      ...DEFAULT_DEPTH_MAP_SETTINGS,
      blurRadiusPx: 0,
      detailBoost: 0,
    });
    expect(depth.data[0]).toBeCloseTo(1, 4);
    expect(depth.data[1]).toBeCloseTo(0, 4);
    const grid = resampleDepthMap(depth, 5, 5);
    expect(grid.length).toBe(25);
    const stats = computeDepthMapStats(depth);
    expect(stats.min).toBeCloseTo(0, 4);
    expect(stats.max).toBeCloseTo(1, 4);
  });
});
