import { describe, expect, it } from 'vitest';
import { detectCheckerboard } from './checkerboard';
import { renderCheckerboard } from './testBoard';
import type { GrayImage, Point2 } from './types';

type Quad = readonly [Point2, Point2, Point2, Point2];

const POSES: Record<string, Quad> = {
  frontal: [
    { x: 40, y: 50 },
    { x: 600, y: 40 },
    { x: 610, y: 440 },
    { x: 30, y: 430 },
  ],
  tilted: [
    { x: 90, y: 60 },
    { x: 560, y: 30 },
    { x: 625, y: 455 },
    { x: 15, y: 405 },
  ],
  rotated: [
    { x: 150, y: 20 },
    { x: 620, y: 110 },
    { x: 500, y: 460 },
    { x: 20, y: 330 },
  ],
};

function worstError(got: readonly Point2[], want: readonly Point2[]): number {
  let worst = 0;
  for (let i = 0; i < want.length; i += 1) {
    const g = got[i];
    const w = want[i];
    worst = Math.max(worst, Math.hypot((g?.x ?? 1e9) - (w?.x ?? 0), (g?.y ?? 1e9) - (w?.y ?? 0)));
  }
  return worst;
}

describe('detectCheckerboard', () => {
  for (const [name, quad] of Object.entries(POSES)) {
    it(`finds 9x6 inner corners in row-major order (${name} pose, mild noise)`, () => {
      const board = renderCheckerboard({
        width: 640,
        height: 480,
        cols: 9,
        rows: 6,
        quad,
        noiseSigma: 3,
        seed: 7,
      });
      const found = detectCheckerboard(board.image, 9, 6);
      expect(found).not.toBeNull();
      expect(found).toHaveLength(54);
      // Either reading direction is allowed, but the order must be a consistent row-major grid.
      const forward = worstError(found ?? [], board.corners);
      const reversed = worstError([...(found ?? [])].reverse(), board.corners);
      expect(Math.min(forward, reversed)).toBeLessThan(0.5);
    });
  }

  it('supports other board sizes', () => {
    const board = renderCheckerboard({
      width: 640,
      height: 480,
      cols: 7,
      rows: 5,
      quad: POSES['frontal'] ?? [],
      seed: 2,
    } as Parameters<typeof renderCheckerboard>[0]);
    const found = detectCheckerboard(board.image, 7, 5);
    expect(found).toHaveLength(35);
  });

  it('returns null for a blank image, noise and a board of the wrong size', () => {
    const blank: GrayImage = { width: 320, height: 240, data: new Uint8Array(320 * 240).fill(180) };
    expect(detectCheckerboard(blank, 9, 6)).toBeNull();
    const noise = new Uint8Array(320 * 240);
    let s = 12345;
    for (let i = 0; i < noise.length; i += 1) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      noise[i] = 100 + (s >>> 24) / 4;
    }
    expect(detectCheckerboard({ width: 320, height: 240, data: noise }, 9, 6)).toBeNull();
    const small = renderCheckerboard({
      width: 640,
      height: 480,
      cols: 5,
      rows: 4,
      quad: POSES['frontal'] ?? [],
    } as Parameters<typeof renderCheckerboard>[0]);
    expect(detectCheckerboard(small.image, 9, 6)).toBeNull();
  });

  it('rejects an impossible board size', () => {
    const blank: GrayImage = { width: 64, height: 64, data: new Uint8Array(64 * 64) };
    expect(detectCheckerboard(blank, 1, 6)).toBeNull();
  });
});
