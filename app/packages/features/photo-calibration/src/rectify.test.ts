import { describe, expect, it } from 'vitest';
import { rectifyGray, rectifyRgba } from './rectify';
import type { GrayImage, Homography } from './types';
import { applyHomography } from './homography';

const IMAGE_TO_PLANE: Homography = [0.25, 0.02, -5, -0.01, 0.25, -4, 0.0002, 0.0001, 1];
const SQUARE_MM = 10;

function checkerAt(x: number, y: number): number {
  return (Math.floor(x / SQUARE_MM) + Math.floor(y / SQUARE_MM)) % 2 === 0 ? 220 : 30;
}

/** A 400x300 photo of a checker plane seen through `IMAGE_TO_PLANE`. */
function photo(): GrayImage {
  const w = 400;
  const h = 300;
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const p = applyHomography(IMAGE_TO_PLANE, { x: x + 0.5, y: y + 0.5 });
      data[y * w + x] = checkerAt(p.x, p.y);
    }
  }
  return { width: w, height: h, data };
}

describe('rectifyGray', () => {
  it('restores a straight-on true-scale checker', () => {
    const out = rectifyGray(photo(), IMAGE_TO_PLANE, {
      pxPerMm: 4,
      widthMm: 70,
      heightMm: 50,
      originMm: { x: 10, y: 10 },
    });
    expect(out.width).toBe(280);
    expect(out.height).toBe(200);
    let checked = 0;
    let wrong = 0;
    for (let y = 0; y < out.height; y += 1) {
      for (let x = 0; x < out.width; x += 1) {
        const mx = 10 + (x + 0.5) / 4;
        const my = 10 + (y + 0.5) / 4;
        const fx = mx % SQUARE_MM;
        const fy = my % SQUARE_MM;
        if (fx < 1 || fx > 9 || fy < 1 || fy > 9) {
          continue;
        }
        checked += 1;
        if (Math.abs((out.data[y * out.width + x] ?? 0) - checkerAt(mx, my)) > 10) {
          wrong += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(30000);
    expect(wrong).toBe(0);
  });

  it('leaves pixels outside the photo black and throws on a singular transform', () => {
    const out = rectifyGray(photo(), IMAGE_TO_PLANE, {
      pxPerMm: 1,
      widthMm: 400,
      heightMm: 300,
      originMm: { x: -200, y: -100 },
    });
    expect(out.data[0]).toBe(0);
    expect(out.data[out.data.length - 1]).toBe(0);
    expect(() =>
      rectifyGray(photo(), [1, 2, 3, 2, 4, 6, 0, 0, 1], { pxPerMm: 1, widthMm: 5, heightMm: 5 }),
    ).toThrow(RangeError);
  });
});

describe('rectifyRgba', () => {
  it('copies colour and marks outside pixels transparent', () => {
    const w = 8;
    const h = 8;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i += 1) {
      data.set([200, 100, 50, 255], i * 4);
    }
    const identity: Homography = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const out = rectifyRgba({ width: w, height: h, data }, identity, {
      pxPerMm: 1,
      widthMm: 12,
      heightMm: 8,
    });
    expect(out.width).toBe(12);
    expect(Array.from(out.data.slice(0, 4))).toEqual([200, 100, 50, 255]);
    const last = (7 * 12 + 11) * 4;
    expect(Array.from(out.data.slice(last, last + 4))).toEqual([0, 0, 0, 0]);
  });
});
