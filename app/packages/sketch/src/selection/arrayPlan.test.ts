import { describe, expect, it } from 'vitest';
import {
  linearArrayCopyCount,
  linearArrayOffsets,
  MAX_ARRAY_COPIES,
  normalizeLinearArray,
} from './arrayPlan';

describe('linearArrayOffsets', () => {
  it('makes countX x countY - 1 copies, X fastest, original excluded', () => {
    const offsets = linearArrayOffsets({
      countX: 3,
      spacingXMm: 10,
      countY: 2,
      spacingYMm: 5,
      angleDeg: 0,
    });
    expect(offsets).toEqual([
      { x: 10, y: 0 },
      { x: 20, y: 0 },
      { x: 0, y: 5 },
      { x: 10, y: 5 },
      { x: 20, y: 5 },
    ]);
  });

  it('rotates the grid by the angle about the original', () => {
    const [first] = linearArrayOffsets({
      countX: 2,
      spacingXMm: 10,
      countY: 1,
      spacingYMm: 0,
      angleDeg: 90,
    });
    expect(first?.x).toBeCloseTo(0, 9);
    expect(first?.y).toBeCloseTo(10, 9);
  });

  it('a single cell makes no copies', () => {
    expect(
      linearArrayOffsets({ countX: 1, spacingXMm: 9, countY: 1, spacingYMm: 9, angleDeg: 0 }),
    ).toEqual([]);
  });

  it('clamps counts and caps the copy total', () => {
    const p = normalizeLinearArray({
      countX: 500,
      spacingXMm: 1,
      countY: 500,
      spacingYMm: 1,
      angleDeg: 0,
    });
    expect(p.countX * p.countY - 1).toBeLessThanOrEqual(MAX_ARRAY_COPIES);
    expect(normalizeLinearArray({ ...p, countX: 0, countY: Number.NaN }).countX).toBe(1);
    expect(
      linearArrayCopyCount({ countX: 4, spacingXMm: 1, countY: 2, spacingYMm: 1, angleDeg: 0 }),
    ).toBe(7);
  });

  it('supports negative spacing (copies run the other way)', () => {
    const [first] = linearArrayOffsets({
      countX: 2,
      spacingXMm: -4,
      countY: 1,
      spacingYMm: 0,
      angleDeg: 0,
    });
    expect(first).toEqual({ x: -4, y: 0 });
  });
});
