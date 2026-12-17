import { describe, expect, it } from 'vitest';
import {
  IDENTITY_HOMOGRAPHY,
  applyHomography,
  composeHomography,
  homographyResidualRms,
  invertHomography,
  solveHomography,
} from './homography';
import type { Homography, Point2 } from './types';
import { mulberry32 } from './util';

const SQUARE: Point2[] = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
];

const TRUTH: Homography = [1.2, 0.15, 30, -0.1, 0.9, 12, 0.0008, 0.0004, 1];

function grid(): Point2[] {
  const out: Point2[] = [];
  for (let y = 0; y <= 100; y += 25) {
    for (let x = 0; x <= 100; x += 25) {
      out.push({ x, y });
    }
  }
  return out;
}

function expectSameMap(a: Homography, b: Homography, tol: number): void {
  for (const p of grid()) {
    const pa = applyHomography(a, p);
    const pb = applyHomography(b, p);
    expect(Math.hypot(pa.x - pb.x, pa.y - pb.y)).toBeLessThan(tol);
  }
}

describe('solveHomography', () => {
  it('recovers the identity', () => {
    const h = solveHomography(SQUARE, SQUARE);
    expect(h).not.toBeNull();
    expectSameMap(h ?? IDENTITY_HOMOGRAPHY, IDENTITY_HOMOGRAPHY, 1e-9);
  });

  it('recovers a pure scale', () => {
    const dst = SQUARE.map((p) => ({ x: p.x * 0.25, y: p.y * 0.25 }));
    const h = solveHomography(SQUARE, dst);
    expect(h).not.toBeNull();
    const q = applyHomography(h ?? IDENTITY_HOMOGRAPHY, { x: 40, y: 80 });
    expect(q.x).toBeCloseTo(10, 9);
    expect(q.y).toBeCloseTo(20, 9);
  });

  it('recovers rotation plus translation', () => {
    const a = Math.PI / 6;
    const dst = SQUARE.map((p) => ({
      x: Math.cos(a) * p.x - Math.sin(a) * p.y + 500,
      y: Math.sin(a) * p.x + Math.cos(a) * p.y - 20,
    }));
    const h = solveHomography(SQUARE, dst);
    expect(h).not.toBeNull();
    const q = applyHomography(h ?? IDENTITY_HOMOGRAPHY, { x: 30, y: 70 });
    expect(q.x).toBeCloseTo(Math.cos(a) * 30 - Math.sin(a) * 70 + 500, 7);
    expect(q.y).toBeCloseTo(Math.sin(a) * 30 + Math.cos(a) * 70 - 20, 7);
  });

  it('round-trips a perspective warp from 4 exact points', () => {
    const dst = SQUARE.map((p) => applyHomography(TRUTH, p));
    const h = solveHomography(SQUARE, dst);
    expect(h).not.toBeNull();
    expectSameMap(h ?? IDENTITY_HOMOGRAPHY, TRUTH, 1e-6);
    const inv = invertHomography(h ?? IDENTITY_HOMOGRAPHY);
    expect(inv).not.toBeNull();
    for (const p of grid()) {
      const back = applyHomography(inv ?? IDENTITY_HOMOGRAPHY, applyHomography(TRUTH, p));
      expect(Math.hypot(back.x - p.x, back.y - p.y)).toBeLessThan(1e-6);
    }
  });

  it('averages noise out with 8 noisy points', () => {
    const rnd = mulberry32(7);
    const src: Point2[] = [
      ...SQUARE,
      { x: 50, y: 0 },
      { x: 100, y: 50 },
      { x: 50, y: 100 },
      { x: 0, y: 50 },
    ];
    const dst = src.map((p) => {
      const q = applyHomography(TRUTH, p);
      return { x: q.x + (rnd() - 0.5) * 0.2, y: q.y + (rnd() - 0.5) * 0.2 };
    });
    const h = solveHomography(src, dst);
    expect(h).not.toBeNull();
    const hh = h ?? IDENTITY_HOMOGRAPHY;
    expectSameMap(hh, TRUTH, 0.3);
    expect(homographyResidualRms(hh, src, dst)).toBeLessThan(0.15);
    expect(
      homographyResidualRms(
        TRUTH,
        src,
        src.map((p) => applyHomography(TRUTH, p)),
      ),
    ).toBe(0);
  });

  it('returns null for degenerate input', () => {
    const line = [0, 1, 2, 3].map((i) => ({ x: i * 10, y: i * 5 }));
    expect(solveHomography(line, SQUARE)).toBeNull();
    expect(solveHomography(SQUARE, line)).toBeNull();
    expect(solveHomography(SQUARE.slice(0, 3), SQUARE.slice(0, 3))).toBeNull();
    expect(solveHomography(SQUARE, SQUARE.slice(0, 3))).toBeNull();
    const same = [0, 1, 2, 3].map(() => ({ x: 5, y: 5 }));
    expect(solveHomography(same, SQUARE)).toBeNull();
  });
});

describe('invert and compose', () => {
  it('rejects a singular matrix', () => {
    expect(invertHomography([1, 2, 3, 2, 4, 6, 0, 0, 1])).toBeNull();
  });

  it('composes so that b applies first', () => {
    const a: Homography = [2, 0, 5, 0, 2, -3, 0, 0, 1];
    const b: Homography = [1, 0.1, 4, 0, 1, 0, 0.001, 0, 1];
    const c = composeHomography(a, b);
    for (const p of grid()) {
      const direct = applyHomography(a, applyHomography(b, p));
      const via = applyHomography(c, p);
      expect(Math.hypot(direct.x - via.x, direct.y - via.y)).toBeLessThan(1e-9);
    }
    const inv = invertHomography(c);
    const id = composeHomography(c, inv ?? IDENTITY_HOMOGRAPHY);
    expectSameMap(id, IDENTITY_HOMOGRAPHY, 1e-9);
  });
});
