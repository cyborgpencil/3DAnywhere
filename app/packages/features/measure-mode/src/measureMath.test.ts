import { describe, expect, it } from 'vitest';
import {
  angleDegrees,
  boltCircle,
  circleFromThreePoints,
  deltas,
  distance,
  fitCircle,
  polylineLength,
} from './measureMath';

const onCircle = (cx: number, cy: number, r: number, deg: number) => ({
  x: cx + r * Math.cos((deg * Math.PI) / 180),
  y: cy + r * Math.sin((deg * Math.PI) / 180),
});

describe('distance helpers', () => {
  it('computes distance, absolute deltas and polyline length', () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
    expect(deltas({ x: 5, y: 1 }, { x: 2, y: 7 })).toEqual({ dx: 3, dy: 6 });
    expect(
      polylineLength([
        { x: 0, y: 0 },
        { x: 3, y: 4 },
        { x: 3, y: 10 },
      ]),
    ).toBe(11);
    expect(polylineLength([{ x: 1, y: 1 }])).toBe(0);
  });
});

describe('circleFromThreePoints', () => {
  it('recovers center and radius', () => {
    const c = circleFromThreePoints(
      onCircle(10, 20, 6.6, 10),
      onCircle(10, 20, 6.6, 140),
      onCircle(10, 20, 6.6, 250),
    );
    expect(c?.center.x).toBeCloseTo(10, 9);
    expect(c?.center.y).toBeCloseTo(20, 9);
    expect(c?.radius).toBeCloseTo(6.6, 9);
  });
  it('rejects collinear and repeated points', () => {
    expect(circleFromThreePoints({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 })).toBeNull();
    expect(circleFromThreePoints({ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 1 })).toBeNull();
  });
});

describe('angleDegrees', () => {
  it('measures the angle at the vertex', () => {
    expect(angleDegrees({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 1 })).toBeCloseTo(90, 9);
    expect(angleDegrees({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: -1, y: 0 })).toBeCloseTo(180, 9);
    expect(angleDegrees({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 1 })).toBeCloseTo(45, 9);
  });
  it('returns 0 for a zero-length ray', () => {
    expect(angleDegrees({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBe(0);
  });
});

describe('fitCircle', () => {
  it('fits many noisy points near a circle', () => {
    const pts = Array.from({ length: 24 }, (_, i) => {
      const p = onCircle(5, -3, 12, i * 15);
      const wobble = ((i * 7) % 5) * 0.004 - 0.008;
      return { x: p.x + wobble, y: p.y - wobble };
    });
    const fit = fitCircle(pts);
    expect(fit?.center.x).toBeCloseTo(5, 1);
    expect(fit?.center.y).toBeCloseTo(-3, 1);
    expect(fit?.radius).toBeCloseTo(12, 1);
    expect(fit?.rms ?? 1).toBeLessThan(0.05);
  });
  it('needs three points and rejects a line', () => {
    expect(
      fitCircle([
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ]),
    ).toBeNull();
    expect(
      fitCircle([
        { x: 0, y: 0 },
        { x: 1, y: 1 },
        { x: 2, y: 2 },
        { x: 3, y: 3 },
      ]),
    ).toBeNull();
  });
});

describe('boltCircle', () => {
  it('finds a 4-hole 50 mm bolt circle with a 90 degree pitch', () => {
    const holes = [0, 90, 180, 270].map((d) => onCircle(40, 40, 25, d));
    const bolt = boltCircle(holes);
    expect(bolt?.diameter).toBeCloseTo(50, 9);
    expect(bolt?.holeCount).toBe(4);
    expect(bolt?.pitchDegrees).toBe(90);
    expect(bolt?.evenlySpaced).toBe(true);
    expect(bolt?.center.x).toBeCloseTo(40, 9);
  });
  it('flags uneven hole spacing', () => {
    const bolt = boltCircle([0, 30, 60, 250].map((d) => onCircle(0, 0, 20, d)));
    expect(bolt?.evenlySpaced).toBe(false);
  });
});
