import { describe, expect, it } from 'vitest';
import { polygonAreaMm2, thickenOpenPolylineMm } from './thicken';

describe('thickenOpenPolylineMm', () => {
  it('thickens straight segments, mitres L corners, and rejects invalid inputs', () => {
    const straight = thickenOpenPolylineMm(
      [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
      ],
      2,
    );
    expect(straight).not.toBeNull();
    expect(polygonAreaMm2(straight ?? [])).toBeCloseTo(80, 6);
    const ys = (straight ?? []).map((p) => p.y);
    expect(Math.min(...ys)).toBeCloseTo(-1, 6);
    expect(Math.max(...ys)).toBeCloseTo(1, 6);

    const corner = thickenOpenPolylineMm(
      [
        { x: 0, y: 0 },
        { x: 30, y: 0 },
        { x: 30, y: 20 },
      ],
      2,
    );
    expect(polygonAreaMm2(corner ?? [])).toBeCloseTo(100, 6);

    expect(
      thickenOpenPolylineMm(
        [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
        ],
        0,
      ),
    ).toBeNull();
    expect(thickenOpenPolylineMm([{ x: 0, y: 0 }], 2)).toBeNull();
  });
});
