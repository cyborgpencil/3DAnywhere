import { describe, expect, it } from 'vitest';
import {
  applyHoleSpacingPattern,
  computeEdgeTangent2d,
  computePointFromHoleReference,
  computeReferenceMeasureSegment,
  computeSensibleHoleOffsetMm,
  flipHoleReferenceSide,
  formatFriendlyEdgeName,
  formatFriendlyFaceName,
  formatFriendlyVertexName,
  holeSpacingWarning,
  inferEdgeNormalSign,
  solveTwoHoleReferences2D,
} from './holeReferenceMath';
import { buildHoleGhostMeshes } from './holeGhostMesh';
import { layoutHoleCallouts } from './holeCalloutLayout';
import type { HoleDraft, HoleFacePlane, HoleReferenceSpec } from './types';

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

  it('computes sensible hole offset (2x diameter or centered on narrow faces)', () => {
    expect(computeSensibleHoleOffsetMm(6)).toBe(12);
    expect(computeSensibleHoleOffsetMm(6.4, 80)).toBe(12.8);
    expect(computeSensibleHoleOffsetMm(10, 30)).toBe(15);
    expect(computeSensibleHoleOffsetMm(8, null)).toBe(16);
  });

  it('computes edge tangents and multi-hole spacing patterns along an edge or face line', () => {
    const tan = computeEdgeTangent2d({ x: -20, y: 10 }, { x: 20, y: 10 });
    expect(tan).toEqual({ x: 1, y: 0 });

    const diagTan = computeEdgeTangent2d({ x: 0, y: 0 }, { x: 3, y: 4 });
    expect(diagTan).toEqual({ x: 0.6, y: 0.8 });

    const pts = applyHoleSpacingPattern({ x: -10, y: 12 }, 3, 15, tan);
    expect(pts).toEqual([
      { x: -10, y: 12 },
      { x: 5, y: 12 },
      { x: 20, y: 12 },
    ]);
  });

  it('flags overlap warnings when hole spacing is smaller than diameter and handles face references', () => {
    const overlapDraft: HoleDraft = {
      face: null,
      targetBodyId: null,
      faceLabel: 'Top',
      facePlane: null,
      pointsMm: [
        { x: 0, y: 0 },
        { x: 6, y: 0 },
      ],
      holeType: 'simple',
      diameterMm: 8,
      depthMode: 'through',
      distanceDepthMm: 10,
      counterboreDiameterMm: 12,
      counterboreDepthMm: 4,
      countersinkDiameterMm: 12,
      countersinkAngleDeg: 90,
      holeCount: 2,
      holeSpacingMm: 6,
    };

    const warnMm = holeSpacingWarning(overlapDraft, 'mm');
    expect(warnMm).toContain('6.00 mm');
    expect(warnMm).toContain('8.00 mm');

    const warnIn = holeSpacingWarning(overlapDraft, 'in');
    expect(warnIn).toContain('in');

    const clearWarning = holeSpacingWarning(
      {
        ...overlapDraft,
        holeSpacingMm: 12,
        pointsMm: [
          { x: 0, y: 0 },
          { x: 12, y: 0 },
        ],
      },
      'mm',
    );
    expect(clearWarning).toBeNull();

    const faceRef: HoleReferenceSpec = {
      kind: 'face',
      id: 'face-side',
      label: 'Side Face (Extrude 1)',
      anchorWorldMm: { x: -30, y: 20, z: 10 },
      endWorldMm: { x: 30, y: 20, z: 10 },
      anchor2dMm: { x: -30, y: 20 },
      end2dMm: { x: 30, y: 20 },
      normalSign: -1,
    };
    const pt = computePointFromHoleReference(faceRef, 12.8, 0, { x: 0, y: 0 });
    expect(pt).toEqual({ x: 0, y: 7.2 });
    const seg = computeReferenceMeasureSegment(faceRef, pt);
    expect(seg.from2d).toEqual({ x: 0, y: 20 });
    expect(seg.distanceMm).toBe(12.8);
  });

  it('flips reference side and solves 2-reference intersections without parallel collapse', () => {
    const frontEdge = edgeRef({ x: -20, y: -15 }, { x: 20, y: -15 }, 1);
    const flipped = flipHoleReferenceSide(frontEdge);
    expect(flipped.normalSign).toBe(-1);
    expect(computePointFromHoleReference(flipped, 10, 0, { x: 0, y: 0 })).toEqual({
      x: 0,
      y: -25,
    });

    const leftEdge = edgeRef({ x: -20, y: -15 }, { x: -20, y: 15 }, -1);
    const solved = solveTwoHoleReferences2D(frontEdge, 10, leftEdge, 12, { x: 0, y: 0 });
    expect(solved).toEqual({ ok: true, point: { x: -8, y: -5 } });

    const backParallel = edgeRef({ x: -20, y: 15 }, { x: 20, y: 15 }, -1);
    const parErr = solveTwoHoleReferences2D(frontEdge, 10, backParallel, 10, { x: 0, y: 0 });
    expect(parErr.ok).toBe(false);

    const holeCenter: HoleReferenceSpec = {
      kind: 'hole-center',
      id: 'hc-1',
      label: 'Hole 1 center',
      anchorWorldMm: { x: 0, y: 0, z: 10 },
      anchor2dMm: { x: 0, y: 0 },
    };
    const radialPt = computePointFromHoleReference(holeCenter, 10, 0, { x: 6, y: 8 });
    expect(radialPt).toEqual({ x: 6, y: 8 });

    const mixedSolved = solveTwoHoleReferences2D(frontEdge, 5, holeCenter, 10, { x: 5, y: -10 });
    expect(mixedSolved.ok).toBe(true);
    if (mixedSolved.ok) {
      expect(mixedSolved.point.y).toBeCloseTo(-10, 3);
      expect(mixedSolved.point.x).toBeCloseTo(0, 3);
    }
  });

  it('produces friendly edge, face, and vertex labels with zero raw numeric hash IDs', () => {
    const topPlane: HoleFacePlane = {
      originMm: { x: 0, y: 0, z: 10 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
    };
    const front = formatFriendlyEdgeName(
      { x: -20, y: -15, z: 10 },
      { x: 20, y: -15, z: 10 },
      topPlane,
    );
    const left = formatFriendlyEdgeName(
      { x: -20, y: -15, z: 10 },
      { x: -20, y: 15, z: 10 },
      topPlane,
    );
    const angledFace = formatFriendlyFaceName({ x: 0.447, y: 0, z: 0.894 });
    const corner = formatFriendlyVertexName({ x: -20, y: -15, z: 10 }, topPlane);

    expect(front).toBe('Front edge');
    expect(left).toBe('Left edge');
    expect(angledFace).toBe('Angled face');
    expect(corner).toBe('Front-left vertex');
    expect(front).not.toMatch(/\d{4,}/);
  });

  it('builds oriented procedural 3D cyan ghost cylinders on hover & angled planes and separates overlapping badges', () => {
    const angle = Math.PI / 4;
    const plane: HoleFacePlane = {
      originMm: { x: 10, y: 20, z: 15 },
      normal: { x: 0, y: Math.sin(angle), z: Math.cos(angle) },
      xAxis: { x: 1, y: 0, z: 0 },
    };
    const baseDraft: HoleDraft = {
      face: null,
      targetBodyId: null,
      faceLabel: 'Angled face',
      facePlane: null,
      pointsMm: [],
      holeType: 'counterbore',
      diameterMm: 6,
      depthMode: 'distance',
      distanceDepthMm: 10,
      counterboreDiameterMm: 10,
      counterboreDepthMm: 3,
      countersinkDiameterMm: 10,
      countersinkAngleDeg: 90,
      holeCount: 2,
      holeSpacingMm: 12,
    };
    const hoverMeshes = buildHoleGhostMeshes(baseDraft, undefined, {
      pt2dMm: { x: 0, y: 0 },
      plane,
    });
    // 2 holes * (bore + counterbore) = 4 cylinder meshes
    expect(hoverMeshes).toHaveLength(4);
    expect(hoverMeshes[0]?.triangleCount).toBeGreaterThan(20);

    const layout = layoutHoleCallouts(
      [
        { id: 'ref1', x: 500, y: 200, width: 96, height: 26 },
        { id: 'ref2', x: 505, y: 202, width: 96, height: 26 },
        { id: 'spacing', x: 502, y: 204, width: 96, height: 26 },
      ],
      { width: 1280, height: 720 },
    );
    const r1 = layout['ref1'];
    const r2 = layout['ref2'];
    const sp = layout['spacing'];
    if (!r1 || !r2 || !sp) throw new Error('Expected callout layout entries');
    const pairs = [
      [r1, r2],
      [r1, sp],
      [r2, sp],
    ];
    for (const pair of pairs) {
      const a = pair[0];
      const b = pair[1];
      if (!a || !b) continue;
      const overlapX = Math.min(a.left + 96, b.left + 96) - Math.max(a.left, b.left);
      const overlapY = Math.min(a.top + 26, b.top + 26) - Math.max(a.top, b.top);
      expect(overlapX <= 0 || overlapY <= 0).toBe(true);
    }
  });
});
