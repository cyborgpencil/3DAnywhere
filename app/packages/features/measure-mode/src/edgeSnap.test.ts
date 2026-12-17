import { describe, expect, it } from 'vitest';
import type { GrayImage } from '../../photo-calibration/src/index';
import { gradientMagnitude, snapToEdge } from './edgeSnap';

function stepImage(width: number, height: number, edgeX: number): GrayImage {
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) data[y * width + x] = x < edgeX ? 30 : 220;
  }
  return { width, height, data };
}

describe('snapToEdge', () => {
  it('moves a nearby pick onto a vertical edge', () => {
    const img = stepImage(64, 64, 32);
    const p = snapToEdge(img, { x: 28, y: 30 }, { radiusPx: 8 });
    expect(Math.abs(p.x - 32)).toBeLessThanOrEqual(1);
    expect(p.y).toBeGreaterThanOrEqual(22);
  });

  it('leaves a pick alone when no edge is in range', () => {
    const img = stepImage(64, 64, 60);
    const start = { x: 10, y: 10 };
    expect(snapToEdge(img, start, { radiusPx: 6 })).toBe(start);
  });

  it('never throws near the image border', () => {
    const img = stepImage(16, 16, 8);
    expect(() => snapToEdge(img, { x: 0, y: 0 })).not.toThrow();
    expect(() => snapToEdge(img, { x: 15.6, y: 15.6 })).not.toThrow();
  });
});

describe('gradientMagnitude', () => {
  it('is zero on flat areas and large on an edge', () => {
    const img = stepImage(32, 32, 16);
    expect(gradientMagnitude(img, 5, 5)).toBe(0);
    expect(gradientMagnitude(img, 16, 5)).toBeGreaterThan(60);
  });
});
