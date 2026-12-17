import { describe, expect, it } from 'vitest';
import { downscaleGray, rgbaToGray } from './grayscale';

describe('rgbaToGray', () => {
  it('uses Rec.601 integer luma and ignores alpha', () => {
    const data = new Uint8Array([255, 255, 255, 0, 0, 0, 0, 255, 255, 0, 0, 255, 0, 255, 0, 9]);
    const g = rgbaToGray({ width: 4, height: 1, data });
    expect(Array.from(g.data)).toEqual([255, 0, 76, 150]);
  });

  it('throws when the buffer is too short', () => {
    expect(() => rgbaToGray({ width: 2, height: 2, data: new Uint8Array(8) })).toThrow(RangeError);
  });
});

describe('downscaleGray', () => {
  it('returns the same image when it already fits', () => {
    const img = { width: 4, height: 2, data: new Uint8Array(8) };
    const r = downscaleGray(img, 10);
    expect(r.image).toBe(img);
    expect(r.scale).toBe(1);
  });

  it('box-filters a 2x downscale exactly', () => {
    const data = new Uint8Array(16);
    // 4x4: top-left 2x2 block = 100, everything else = 0 except bottom-right block = 200
    for (const [x, y] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ] as const) {
      data[y * 4 + x] = 100;
    }
    for (const [x, y] of [
      [2, 2],
      [3, 2],
      [2, 3],
      [3, 3],
    ] as const) {
      data[y * 4 + x] = 200;
    }
    const r = downscaleGray({ width: 4, height: 4, data }, 2);
    expect(r.scale).toBe(0.5);
    expect(r.image.width).toBe(2);
    expect(r.image.height).toBe(2);
    expect(Array.from(r.image.data)).toEqual([100, 0, 0, 200]);
  });

  it('preserves the mean on a non-integer ratio', () => {
    const data = new Uint8Array(30 * 20).fill(120);
    const r = downscaleGray({ width: 30, height: 20, data }, 7);
    expect(r.image.width).toBe(7);
    expect(r.image.height).toBe(4);
    expect(new Set(r.image.data)).toEqual(new Set([120]));
    expect(r.scale).toBeCloseTo(7 / 30, 12);
  });
});
