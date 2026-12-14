import { describe, expect, it } from 'vitest';
import type { SketchNode } from '@3da/core';
import {
  computeThreePointArc3D,
  extract3DSketchCurvesAndProfiles,
  fitPlaneToPoints3D,
  sampleArc3DPoints,
  sampleSpline3DPoints,
} from './sketch3dMath';

function make3DSketch(
  points: Record<string, { x: number; y: number; z: number }>,
  entities: SketchNode['entities'],
): SketchNode {
  const all: Record<string, SketchNode['entities'][string]> = {};
  for (const [id, p] of Object.entries(points)) {
    all[id] = { id, kind: 'point', xMm: p.x, yMm: p.y, zMm: p.z, construction: false };
  }
  Object.assign(all, entities);
  return {
    id: 'sk3d',
    kind: 'sketch',
    name: '3D Sketch 1',
    parentId: 'cmp1',
    visible: true,
    locked: false,
    planeId: 'pl-xy',
    space: '3d',
    entities: all,
    dimensions: {},
    constraints: {},
  };
}

describe('sketch3dMath', () => {
  it('computes 3D three-point arc circumcenter, normal, and sampled points', () => {
    const start = { x: 10, y: 0, z: 0 };
    const mid = { x: 0, y: 0, z: 10 };
    const end = { x: -10, y: 0, z: 0 };
    const geom = computeThreePointArc3D(start, mid, end);
    expect(geom.isCollinear).toBe(false);
    expect(geom.radiusMm).toBeCloseTo(10, 4);
    expect(geom.centerMm.x).toBeCloseTo(0, 4);
    expect(geom.centerMm.y).toBeCloseTo(0, 4);
    expect(geom.centerMm.z).toBeCloseTo(0, 4);
    const pts = sampleArc3DPoints(start, mid, end, 16);
    expect(pts[0]).toEqual(start);
    expect(pts[pts.length - 1]).toEqual(end);
    expect(pts.some((p) => Math.abs(p.z - 10) < 0.5)).toBe(true);
  });

  it('samples 3D splines in both through and control modes', () => {
    const pts = [
      { x: 0, y: 0, z: 0 },
      { x: 10, y: 15, z: 20 },
      { x: 25, y: 5, z: 35 },
    ];
    const throughPts = sampleSpline3DPoints(pts, { mode: 'through', segmentsPerSpan: 4 });
    const controlPts = sampleSpline3DPoints(pts, { mode: 'control', segmentsPerSpan: 4 });
    expect(throughPts.length).toBeGreaterThan(5);
    expect(controlPts.length).toBeGreaterThan(5);
    expect(throughPts[throughPts.length - 1]).toEqual(pts[2]);
  });

  it('fits a plane to tilted coplanar points and rejects non-planar quads', () => {
    const flat = fitPlaneToPoints3D([
      { x: 0, y: 0, z: 0 },
      { x: 20, y: 0, z: 20 },
      { x: 20, y: 15, z: 20 },
      { x: 0, y: 15, z: 0 },
    ]);
    expect(flat?.isPlanar).toBe(true);
    expect(flat?.maxDeviationMm ?? 1).toBeLessThan(0.001);

    const warped = fitPlaneToPoints3D([
      { x: 0, y: 0, z: 0 },
      { x: 20, y: 0, z: 0 },
      { x: 20, y: 20, z: 0 },
      { x: 0, y: 20, z: 10 },
    ]);
    expect(warped?.isPlanar).toBe(false);
    expect(warped?.maxDeviationMm ?? 0).toBeGreaterThan(1);
  });

  it('extracts open 3D sweep curves and coplanar closed profiles from a 3D sketch', () => {
    const sketch = make3DSketch(
      {
        p1: { x: 0, y: 0, z: 0 },
        p2: { x: 20, y: 0, z: 0 },
        p3: { x: 20, y: 20, z: 20 },
        p4: { x: 0, y: 20, z: 20 },
        q1: { x: 50, y: 0, z: 0 },
        q2: { x: 50, y: 10, z: 15 },
        q3: { x: 70, y: 25, z: 30 },
      },
      {
        l1: { id: 'l1', kind: 'line', startPointId: 'p1', endPointId: 'p2', construction: false },
        l2: { id: 'l2', kind: 'line', startPointId: 'p2', endPointId: 'p3', construction: false },
        l3: { id: 'l3', kind: 'line', startPointId: 'p3', endPointId: 'p4', construction: false },
        l4: { id: 'l4', kind: 'line', startPointId: 'p4', endPointId: 'p1', construction: false },
        s1: { id: 's1', kind: 'line', startPointId: 'q1', endPointId: 'q2', construction: false },
        s2: { id: 's2', kind: 'line', startPointId: 'q2', endPointId: 'q3', construction: false },
      },
    );
    const out = extract3DSketchCurvesAndProfiles(sketch);
    expect(out.coplanarProfiles.length).toBe(1);
    expect(out.coplanarProfiles[0]?.areaMm2).toBeGreaterThan(400);
    expect(out.curves3d.length).toBe(2);
    expect(out.curves3d.some((c) => !c.closed)).toBe(true);
    expect(out.curves3d.some((c) => c.closed)).toBe(true);
  });
});
