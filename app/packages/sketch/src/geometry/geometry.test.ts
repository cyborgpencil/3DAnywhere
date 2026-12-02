import { describe, expect, it } from 'vitest';
import {
  computeArcThroughPointFromRadius,
  computeArcThroughPointFromSweep,
  computeThreePointArc,
  sampleArcPoints,
} from './arcMath';
import { idsInsideSelectBox, isCrossingSelectBox } from '../selection/boxSelect';
import {
  applyRectangleTypedSize,
  computeLineEndpointFromPolar,
  computeLineMetrics,
  computeRectangleCorners,
  distanceMm,
  midpointMm,
} from './primitives';

describe('sketch geometry primitives and arc math', () => {
  it('computes line metrics, rectangle corners/sizes, and 3-point arc math + sampling', () => {
    const start = { x: 10, y: 20 };
    const end = computeLineEndpointFromPolar(start, 50, 36.86989764584402);
    expect(end.x).toBeCloseTo(50, 3);
    expect(end.y).toBeCloseTo(50, 3);

    const metrics = computeLineMetrics(start, end);
    expect(metrics.lengthMm).toBeCloseTo(50, 3);
    expect(metrics.angleDeg).toBeCloseTo(36.87, 2);
    expect(midpointMm(start, end)).toEqual({ x: 30, y: 35 });
    expect(distanceMm(start, end)).toBeCloseTo(50, 3);

    const opp = applyRectangleTypedSize({ x: 0, y: 0 }, { x: -12, y: 8 }, 60, 40);
    expect(opp).toEqual({ x: -60, y: 40 });

    const rect = computeRectangleCorners({ x: 0, y: 0 }, { x: 60, y: 40 });
    expect(rect.widthMm).toBe(60);
    expect(rect.heightMm).toBe(40);
    expect(rect.corners).toEqual([
      { x: 0, y: 0 },
      { x: 60, y: 0 },
      { x: 60, y: 40 },
      { x: 0, y: 40 },
    ]);

    const aStart = { x: 65, y: 75 };
    const aEnd = { x: 107, y: 75 };
    const midFromSweep = computeArcThroughPointFromSweep(aStart, aEnd, 120, 1);
    const arc = computeThreePointArc(aStart, aEnd, midFromSweep);

    expect(arc.isCollinear).toBe(false);
    expect(arc.chordMm).toBeCloseTo(42, 4);
    expect(arc.sweepDeg).toBeCloseTo(120, 2);
    expect(arc.radiusMm).toBeCloseTo(24.2487, 2);

    const midFromRadius = computeArcThroughPointFromRadius(aStart, aEnd, 24.2487113, 1);
    const arc2 = computeThreePointArc(aStart, aEnd, midFromRadius);
    expect(arc2.sweepDeg).toBeCloseTo(120, 1);
    expect(arc2.radiusMm).toBeCloseTo(24.25, 2);

    const sampled = sampleArcPoints(arc, 8);
    expect(sampled).toHaveLength(9);
    expect(sampled[0]).toEqual(aStart);
    expect(sampled[8]).toEqual(aEnd);

    const collinear = computeThreePointArc({ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 10, y: 0 });
    expect(collinear.isCollinear).toBe(true);
    expect(sampleArcPoints(collinear)).toEqual([]);

    expect(isCrossingSelectBox({ x1: 0, y1: 0, x2: 10, y2: 10 })).toBe(false);
    expect(isCrossingSelectBox({ x1: 10, y1: 0, x2: 0, y2: 10 })).toBe(true);
    const samples = [
      { id: 'inside', points: [{ x: 5, y: 5 }] },
      {
        id: 'cross',
        points: [
          { x: 0, y: 5 },
          { x: 20, y: 5 },
        ],
      },
      { id: 'out', points: [{ x: 30, y: 30 }] },
    ];
    expect(idsInsideSelectBox(samples, { x1: 2, y1: 2, x2: 12, y2: 12 })).toEqual(['inside']);
    expect(idsInsideSelectBox(samples, { x1: 12, y1: 2, x2: 2, y2: 12 }).sort()).toEqual([
      'cross',
      'inside',
    ]);
  });
});
