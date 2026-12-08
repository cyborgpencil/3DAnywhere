import { describe, expect, it } from 'vitest';
import {
  computePointFromHoleReference,
  computeReferenceMeasureSegment,
  inferEdgeNormalSign,
} from './holeReferenceMath';
import type { HoleReferenceSpec } from './types';

function edgeRef(
  start: { readonly x: number; readonly y: number },
  end: { readonly x: number; readonly y: number },
  normalSign?: 1 | -1,
): HoleReferenceSpec {
  return {
    kind: 'edge',
    id: 'edge-1',
    label: 'Edge 1 (Extrude 1)',
    anchorWorldMm: { x: start.x, y: start.y, z: 12 },
    endWorldMm: { x: end.x, y: end.y, z: 12 },
    anchor2dMm: start,
    end2dMm: end,
    ...(normalSign !== undefined ? { normalSign } : {}),
  };
}

describe('holeReferenceMath', () => {
  it('places hole perpendicularly from a horizontal or vertical edge using seed side', () => {
    const horiz = edgeRef({ x: -40, y: -25 }, { x: 40, y: -25 });
    const pt = computePointFromHoleReference(horiz, 12, 0, { x: 5, y: 0 });
    expect(pt).toEqual({ x: 5, y: -13 });

    const neg = computePointFromHoleReference(
      {
        ...horiz,
        normalSign: inferEdgeNormalSign(horiz.anchor2dMm, { x: 40, y: -25 }, { x: 5, y: 0 }),
      },
      -5,
      0,
      { x: 5, y: -13 },
    );
    expect(neg).toEqual({ x: 5, y: -30 });

    const vert = edgeRef({ x: 40, y: -25 }, { x: 40, y: 25 });
    expect(computePointFromHoleReference(vert, 8, 0, { x: 10, y: 3 })).toEqual({ x: 32, y: 3 });
  });

  it('supports diagonal edges and falls back to edge midpoint when no seed point is given', () => {
    const diag = edgeRef({ x: 0, y: 0 }, { x: 30, y: 40 }, 1);
    const pt = computePointFromHoleReference(diag, 10, 0);
    // Midpoint (15, 20), unit normal (-0.8, 0.6) -> (7, 26)
    expect(pt.x).toBeCloseTo(7, 3);
    expect(pt.y).toBeCloseTo(26, 3);
  });

  it('computes X/Y offsets for node, object, and outliner references and degenerate edges', () => {
    const nodeRef: HoleReferenceSpec = {
      kind: 'node',
      id: 'v-1',
      label: 'Vertex 1',
      anchorWorldMm: { x: -20, y: 10, z: 12 },
      anchor2dMm: { x: -20, y: 10 },
    };
    expect(computePointFromHoleReference(nodeRef, 15, -4)).toEqual({ x: -5, y: 6 });

    const outlinerRef: HoleReferenceSpec = {
      ...nodeRef,
      kind: 'outliner',
      label: 'Sketch 1',
    };
    expect(computePointFromHoleReference(outlinerRef, 7.5, 2.25)).toEqual({
      x: -12.5,
      y: 12.25,
    });

    const degenEdge = edgeRef({ x: 4, y: 5 }, { x: 4, y: 5 });
    expect(computePointFromHoleReference(degenEdge, 6, -2)).toEqual({ x: 10, y: 3 });
  });

  it('computes shortest perpendicular measurement segment for overlay callout', () => {
    const horiz = edgeRef({ x: -40, y: -25 }, { x: 40, y: -25 }, 1);
    const seg = computeReferenceMeasureSegment(horiz, { x: 11, y: -13 });
    expect(seg.from2d).toEqual({ x: 11, y: -25 });
    expect(seg.to2d).toEqual({ x: 11, y: -13 });
    expect(seg.distanceMm).toBe(12);

    const nodeRef: HoleReferenceSpec = {
      kind: 'object',
      id: 'body-1',
      label: 'Extrude 1',
      anchorWorldMm: { x: 0, y: 0, z: 12 },
      anchor2dMm: { x: 0, y: 0 },
    };
    const nodeSeg = computeReferenceMeasureSegment(nodeRef, { x: 3, y: 4 });
    expect(nodeSeg.from2d).toEqual({ x: 0, y: 0 });
    expect(nodeSeg.distanceMm).toBe(5);
  });
});
