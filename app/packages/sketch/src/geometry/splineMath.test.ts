import { describe, expect, it } from 'vitest';
import {
  computeSplineCurvatureComb,
  computeSplineTangentHandles,
  isSplineClosedPoints,
  isSplineEntityClosed,
  sampleSplinePoints,
} from './splineMath';

describe('splineMath', () => {
  it('handles degenerate 0, 1, and 2 point inputs safely', () => {
    expect(sampleSplinePoints([])).toEqual([]);
    expect(sampleSplinePoints([{ x: 1, y: 2 }])).toEqual([{ x: 1, y: 2 }]);
    expect(
      sampleSplinePoints([
        { x: 0, y: 0 },
        { x: 10, y: 5 },
      ]),
    ).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 5 },
    ]);
  });

  it('interpolates every input point smoothly in open through-points mode', () => {
    const pts = [
      { x: -30, y: -5 },
      { x: -8, y: 28 },
      { x: 18, y: -10 },
      { x: 44, y: 26 },
      { x: 70, y: 2 },
    ];
    const sampled = sampleSplinePoints(pts, {
      closed: false,
      mode: 'through',
      segmentsPerSpan: 10,
    });
    expect(sampled.length).toBe(4 * 10 + 1);
    expect(sampled[0]).toEqual(pts[0]);
    expect(sampled[10]).toEqual(pts[1]);
    expect(sampled[20]).toEqual(pts[2]);
    expect(sampled[30]).toEqual(pts[3]);
    expect(sampled[40]).toEqual(pts[4]);
  });

  it('wraps smoothly on closed through-points splines and avoids duplicate tail vertices', () => {
    const loop = [
      { x: -10, y: 0 },
      { x: 0, y: 10 },
      { x: 10, y: 0 },
      { x: 0, y: -10 },
    ];
    const sampled = sampleSplinePoints(loop, { closed: true, mode: 'through', segmentsPerSpan: 8 });
    expect(sampled.length).toBe(4 * 8 + 1);
    const first = loop[0];
    expect(sampled[0]).toEqual(first);
    expect(sampled[sampled.length - 1]).toEqual(first);
    if (!first) throw new Error('expected first loop point');
    expect(isSplineClosedPoints([...loop, first])).toBe(true);
    expect(isSplineEntityClosed(['p1', 'p2', 'p3', 'p1'])).toBe(true);
    expect(isSplineEntityClosed(['p1', 'p2', 'p3'])).toBe(false);
  });

  it('keeps control-point B-spline curve inside control polygon convex hull and clamps endpoints', () => {
    const ctrl = [
      { x: 0, y: 0 },
      { x: 10, y: 20 },
      { x: 30, y: 20 },
      { x: 40, y: 0 },
    ];
    const sampled = sampleSplinePoints(ctrl, {
      closed: false,
      mode: 'control',
      segmentsPerSpan: 8,
    });
    expect(sampled.length).toBeGreaterThan(20);
    expect(sampled[0]).toEqual({ x: 0, y: 0 });
    expect(sampled[sampled.length - 1]).toEqual({ x: 40, y: 0 });
    for (const pt of sampled) {
      expect(pt.x).toBeGreaterThanOrEqual(-1e-6);
      expect(pt.x).toBeLessThanOrEqual(40 + 1e-6);
      expect(pt.y).toBeGreaterThanOrEqual(-1e-6);
      expect(pt.y).toBeLessThanOrEqual(20 + 1e-6);
    }

    const closedCtrl = sampleSplinePoints(ctrl, {
      closed: true,
      mode: 'control',
      segmentsPerSpan: 6,
    });
    expect(closedCtrl.length).toBe(4 * 6 + 1);
    expect(closedCtrl[0]).toEqual(closedCtrl[closedCtrl.length - 1]);
  });

  it('computes tangent handles for selected points and curvature comb normals for non-collinear curves', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 10, y: 12 },
      { x: 24, y: -4 },
      { x: 36, y: 10 },
    ];
    const handles = computeSplineTangentHandles(pts, 1, false);
    expect(handles).not.toBeNull();
    if (handles) {
      const midX = (handles.inHandleMm.x + handles.outHandleMm.x) / 2;
      const midY = (handles.inHandleMm.y + handles.outHandleMm.y) / 2;
      expect(midX).toBeCloseTo(10, 3);
      expect(midY).toBeCloseTo(12, 3);
    }
    const sampled = sampleSplinePoints(pts, { closed: false, mode: 'through', segmentsPerSpan: 8 });
    const comb = computeSplineCurvatureComb(sampled, 40);
    expect(comb.length).toBeGreaterThan(10);
    expect(
      comb.some((c) => Math.hypot(c.endMm.x - c.startMm.x, c.endMm.y - c.startMm.y) > 0.1),
    ).toBe(true);
  });
});
