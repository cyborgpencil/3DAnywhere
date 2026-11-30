import { describe, expect, it } from 'vitest';
import { polygonAreaMm2, thickenOpenPolylineMm } from './thicken';

describe('thickenOpenPolylineMm', () => {
  it('turns a straight segment into a centred rectangle', () => {
    const out = thickenOpenPolylineMm(
      [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
      ],
      2,
    );
    expect(out).not.toBeNull();
    expect(polygonAreaMm2(out ?? [])).toBeCloseTo(80, 6);
    const ys = (out ?? []).map((p) => p.y);
    expect(Math.min(...ys)).toBeCloseTo(-1, 6);
    expect(Math.max(...ys)).toBeCloseTo(1, 6);
  });

  it('mitres an L corner so the area equals length × thickness', () => {
    const out = thickenOpenPolylineMm(
      [
        { x: 0, y: 0 },
        { x: 30, y: 0 },
        { x: 30, y: 20 },
      ],
      2,
    );
    // Centre-line length 50 × thickness 2 = 100 for a mitred 90° join.
    expect(polygonAreaMm2(out ?? [])).toBeCloseTo(100, 6);
  });

  it('returns null for zero thickness or a single point', () => {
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
