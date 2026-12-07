import { describe, expect, it } from 'vitest';
import {
  computeEllipseFromCornerBox,
  ellipseAxisEndpointsMm,
  ellipseBoundsMm,
  ellipseFocus1Mm,
  nearestPointOnEllipse,
  normalizeEllipseRadii,
  sampleEllipsePoints,
} from './ellipseMath';

describe('ellipseMath', () => {
  it('normalizes major >= minor by rotating 90 degrees when swapped', () => {
    const norm = normalizeEllipseRadii(10, 25, 20);
    expect(norm.majorRadiusMm).toBe(25);
    expect(norm.minorRadiusMm).toBe(10);
    expect(norm.angleDeg).toBe(110);
  });

  it('samples a closed 64-segment ellipse polyline with rotated axis endpoints and focus', () => {
    const center = { x: 30, y: 10 };
    const sampled = sampleEllipsePoints(center, 30, 16, 20, 64);
    expect(sampled).toHaveLength(65);
    expect(sampled[0]).toEqual(sampled[sampled.length - 1]);

    const axes = ellipseAxisEndpointsMm(center, 30, 16, 20);
    expect(Math.hypot(axes.majorPosMm.x - 30, axes.majorPosMm.y - 10)).toBeCloseTo(30, 3);
    expect(Math.hypot(axes.minorPosMm.x - 30, axes.minorPosMm.y - 10)).toBeCloseTo(16, 3);

    const f1 = ellipseFocus1Mm(center, 30, 16, 20);
    const expectedC = Math.sqrt(30 * 30 - 16 * 16);
    expect(Math.hypot(f1.x - 30, f1.y - 10)).toBeCloseTo(expectedC, 3);

    const bounds = ellipseBoundsMm(center, 30, 16, 0);
    expect(bounds).toEqual({ minX: 0, maxX: 60, minY: -6, maxY: 26 });
  });

  it('computes corner-box ellipse and nearest boundary point distance', () => {
    const box = computeEllipseFromCornerBox({ x: 0, y: 0 }, { x: 20, y: 40 });
    expect(box).toEqual({
      centerMm: { x: 10, y: 20 },
      majorRadiusMm: 20,
      minorRadiusMm: 10,
      angleDeg: 90,
    });
    const near = nearestPointOnEllipse({ x: 30, y: 20 }, { x: 10, y: 20 }, 20, 10, 90);
    expect(near.distanceMm).toBeCloseTo(10, 2);
  });
});
