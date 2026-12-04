import { describe, expect, it } from 'vitest';
import { formatMeasureHint } from '../sketchAux';
import { buildMeasureOverlay, measureAngleDeg, measureReadout } from './measureGeometry';

const project = (p: { x: number; y: number }) => ({ x: 100 + p.x * 4, y: 200 - p.y * 4 });

describe('measure geometry', () => {
  it('measures the angle from the sketch X axis', () => {
    expect(measureAngleDeg({ x: 0, y: 0 }, { x: 10, y: 10 })).toBeCloseTo(45);
    expect(measureAngleDeg({ x: 0, y: 0 }, { x: -10, y: 0 })).toBeCloseTo(180);
    expect(measureAngleDeg({ x: 0, y: 0 }, { x: 0, y: -5 })).toBeCloseTo(-90);
    expect(measureAngleDeg({ x: 3, y: 3 }, { x: 3, y: 3 })).toBe(0);
  });

  it('formats distance, ΔX, ΔY and angle in the display unit', () => {
    const r = measureReadout({ x: -40, y: -10 }, { x: 30, y: 30 });
    expect(r.distance).toContain('80.62');
    expect(r.dx).toContain('70');
    expect(r.dy).toContain('40');
    expect(r.angle).toBe('29.7°');
  });

  it('returns nothing without a first point, or while waiting with no hover', () => {
    expect(buildMeasureOverlay(null, { x: 1, y: 1 }, project)).toBeNull();
    expect(buildMeasureOverlay({ a: { x: 0, y: 0 }, b: null }, null, project)).toBeNull();
  });

  it('follows the hover point while live and fixes the second point once picked', () => {
    const live = buildMeasureOverlay({ a: { x: 0, y: 0 }, b: null }, { x: 10, y: 5 }, project);
    expect(live?.live).toBe(true);
    expect(live?.bPx).toEqual({ x: 140, y: 180 });
    expect(live?.cornerPx).toEqual({ x: 140, y: 200 });
    const done = buildMeasureOverlay(
      { a: { x: 0, y: 0 }, b: { x: 0, y: 10 } },
      { x: 99, y: 99 },
      project,
    );
    expect(done?.live).toBe(false);
    expect(done?.bPx).toEqual({ x: 100, y: 160 });
    expect(done?.readout.angle).toBe('90.0°');
  });

  it('adds the angle to the finished hint pill text', () => {
    expect(formatMeasureHint('done', undefined, { x: 0, y: 0 }, { x: 10, y: 10 })).toContain(
      '∠ 45.0°',
    );
    expect(formatMeasureHint('second')).toBe('Measure: click the second point');
  });
});
