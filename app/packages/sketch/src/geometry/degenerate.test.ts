import {
  addSketchEntityCommand,
  createDocument,
  createSketchCommand,
  getSketchNode,
  type Vec2Mm,
} from '@3da/core';
import { describe, expect, it } from 'vitest';
import { computeArcThroughPointFromSweep, computeThreePointArc } from './arcMath';
import { ellipseFocus1Mm, normalizeEllipseRadii, sampleEllipsePoints } from './ellipseMath';
import { mirrorPointAcrossLine } from './mirrorMath';
import { clampPolygonSides, computeRegularPolygonVertices } from './polygonMath';
import {
  applyRectangleTypedSize,
  computeLineEndpointFromPolar,
  computeLineMetrics,
  computeRectangleCorners,
  distanceMm,
  midpointMm,
} from './primitives';
import { sampleSplinePoints } from './splineMath';
import { planSketchDragTrim } from './trimMath';

function expectFinitePoint(pt: Vec2Mm): void {
  expect(Number.isFinite(pt.x)).toBe(true);
  expect(Number.isFinite(pt.y)).toBe(true);
}

function createSeqIds(): () => string {
  let seq = 0;
  return () => {
    seq += 1;
    return `id-${String(seq)}`;
  };
}

describe('degenerate sketch geometry handling', () => {
  it('handles zero-length lines, polar endpoints, and zero-area rectangles cleanly', () => {
    const origin = { x: 12.5, y: -7.25 };
    expect(distanceMm(origin, origin)).toBe(0);
    expect(midpointMm(origin, origin)).toEqual(origin);
    expect(computeLineMetrics(origin, origin)).toEqual({ lengthMm: 0, angleDeg: 0 });
    expect(computeLineEndpointFromPolar(origin, 0, 45)).toEqual(origin);

    const zeroRect = computeRectangleCorners(origin, origin);
    expect(zeroRect.widthMm).toBe(0);
    expect(zeroRect.heightMm).toBe(0);
    expect(zeroRect.corners).toHaveLength(4);
    for (const c of zeroRect.corners) expectFinitePoint(c);

    const zeroSized = applyRectangleTypedSize(origin, null, 0, 0);
    expect(zeroSized).toEqual(origin);
  });

  it('marks collinear and coincident 3-point arcs safely without NaN or Infinity', () => {
    const collinear = computeThreePointArc({ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 10, y: 0 });
    expect(collinear.isCollinear).toBe(true);
    expect(collinear.radiusMm).toBe(0);
    expect(collinear.sweepDeg).toBe(0);
    expectFinitePoint(collinear.centerMm);

    const coincident = computeThreePointArc({ x: 5, y: 5 }, { x: 5, y: 5 }, { x: 5, y: 5 });
    expect(coincident.isCollinear).toBe(true);
    expect(coincident.chordMm).toBe(0);
    expectFinitePoint(coincident.centerMm);

    const throughFallback = computeArcThroughPointFromSweep(
      { x: 4, y: -3 },
      { x: 4, y: -3 },
      90,
      1,
    );
    expect(throughFallback).toEqual({ x: 4, y: -3 });
  });

  it('handles zero-radius ellipses, clamped polygons, and zero-length mirror axes', () => {
    const norm = normalizeEllipseRadii(0, 0, 195);
    expect(norm.majorRadiusMm).toBe(0);
    expect(norm.minorRadiusMm).toBe(0);
    expect(Number.isFinite(norm.angleDeg)).toBe(true);
    expect(sampleEllipsePoints({ x: 0, y: 0 }, 0, 10, 0)).toEqual([]);
    expectFinitePoint(ellipseFocus1Mm({ x: 3, y: 4 }, 0, 0, 0));

    expect(clampPolygonSides(0)).toBe(3);
    expect(clampPolygonSides(Number.NaN)).toBe(6);
    const collapsedPoly = computeRegularPolygonVertices({ x: 5, y: -2 }, 0, 2, 0, 'circumscribed');
    expect(collapsedPoly).toHaveLength(3);
    for (const vertex of collapsedPoly) {
      expect(vertex).toEqual({ x: 5, y: -2 });
    }

    expect(mirrorPointAcrossLine({ x: 10, y: 20 }, { x: 3, y: 4 }, { x: 3, y: 4 })).toEqual({
      x: 10,
      y: 20,
    });
  });

  it('handles empty/coincident splines and trim plans on degenerate entities', () => {
    expect(sampleSplinePoints([])).toEqual([]);
    expect(sampleSplinePoints([{ x: 1, y: 2 }])).toEqual([{ x: 1, y: 2 }]);
    const coincidentSpline = sampleSplinePoints([
      { x: 5, y: 5 },
      { x: 5, y: 5 },
      { x: 5, y: 5 },
    ]);
    expect(coincidentSpline.length).toBeGreaterThan(0);
    for (const pt of coincidentSpline) expectFinitePoint(pt);

    const nextId = createSeqIds();
    let doc = createDocument({ idGenerator: nextId });
    doc = createSketchCommand({ id: 'sk-deg' }).apply(doc).nextDoc;
    doc = addSketchEntityCommand('sk-deg', {
      id: 'p1',
      kind: 'point',
      xMm: 0,
      yMm: 0,
      construction: false,
    }).apply(doc).nextDoc;
    doc = addSketchEntityCommand('sk-deg', {
      id: 'p2',
      kind: 'point',
      xMm: 0,
      yMm: 0,
      construction: false,
    }).apply(doc).nextDoc;
    doc = addSketchEntityCommand('sk-deg', {
      id: 'l1',
      kind: 'line',
      startPointId: 'p1',
      endPointId: 'p2',
      construction: false,
    }).apply(doc).nextDoc;
    const sketch = getSketchNode(doc, 'sk-deg');
    expect(sketch).not.toBeNull();
    if (sketch) {
      const trim = planSketchDragTrim(
        sketch,
        [{ x: 0, y: 0 }],
        { mode: 'trim', cleanUp: 'merge-nodes' },
        nextId,
      );
      expect(trim?.removedCount).toBe(1);
      expect(trim?.patch.removeEntityIds).toContain('l1');
    }
  });
});
