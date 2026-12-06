import { describe, expect, it } from 'vitest';
import type { Vec2Mm } from '@3da/core';
import {
  POLYGON_MAX_SIDES,
  POLYGON_MIN_SIDES,
  clampPolygonSides,
  computePolygonApothemMm,
  computePolygonVertexRadiusMm,
  computeRegularPolygonVertices,
} from './polygonMath';
import { distanceMm, midpointMm } from './primitives';

function vertexAt(vertices: readonly Vec2Mm[], index: number): Vec2Mm {
  const v = vertices[index];
  if (!v) throw new Error(`Missing vertex ${String(index)}`);
  return v;
}

describe('polygonMath', () => {
  it('clamps sides cleanly across 3..64 bounds and non-finite inputs', () => {
    expect(clampPolygonSides(3)).toBe(POLYGON_MIN_SIDES);
    expect(clampPolygonSides(1)).toBe(POLYGON_MIN_SIDES);
    expect(clampPolygonSides(64)).toBe(POLYGON_MAX_SIDES);
    expect(clampPolygonSides(120)).toBe(POLYGON_MAX_SIDES);
    expect(clampPolygonSides(7.6)).toBe(8);
    expect(clampPolygonSides(Number.NaN)).toBe(6);
  });

  it('computes inscribed triangle and 64-gon vertices at exact radius and equal edge lengths', () => {
    const tri = computeRegularPolygonVertices({ x: 10, y: 20 }, 30, 3, 0, 'inscribed');
    expect(tri).toHaveLength(3);
    for (const v of tri) {
      expect(distanceMm({ x: 10, y: 20 }, v)).toBeCloseTo(30, 3);
    }
    const [t0, t1, t2] = [vertexAt(tri, 0), vertexAt(tri, 1), vertexAt(tri, 2)];
    expect(distanceMm(t0, t1)).toBeCloseTo(distanceMm(t1, t2), 3);
    expect(distanceMm(t1, t2)).toBeCloseTo(distanceMm(t2, t0), 3);

    const g64 = computeRegularPolygonVertices({ x: 0, y: 0 }, 25, 64, 0, 'inscribed');
    expect(g64).toHaveLength(64);
    const edgeLen = distanceMm(vertexAt(g64, 0), vertexAt(g64, 1));
    for (let i = 0; i < 64; i += 1) {
      const curr = vertexAt(g64, i);
      const next = vertexAt(g64, (i + 1) % 64);
      expect(distanceMm({ x: 0, y: 0 }, curr)).toBeCloseTo(25, 3);
      expect(distanceMm(curr, next)).toBeCloseTo(edgeLen, 3);
    }
  });

  it('computes circumscribed vertices so edge midpoints lie at apothem distance along angleRad', () => {
    const hex = computeRegularPolygonVertices({ x: 30, y: 10 }, 25, 6, 0, 'circumscribed');
    expect(hex).toHaveLength(6);
    const expectedVertexR = computePolygonVertexRadiusMm(25, 6, 'circumscribed');
    expect(expectedVertexR).toBeCloseTo(25 / Math.cos(Math.PI / 6), 4);
    expect(computePolygonApothemMm(expectedVertexR, 6)).toBeCloseTo(25, 4);

    const edge0Mid = midpointMm(vertexAt(hex, 0), vertexAt(hex, 1));
    expect(edge0Mid.x).toBeCloseTo(30 + 25, 3);
    expect(edge0Mid.y).toBeCloseTo(10, 3);
    for (let i = 0; i < 6; i += 1) {
      const v0 = vertexAt(hex, i);
      const mid = midpointMm(v0, vertexAt(hex, (i + 1) % 6));
      expect(distanceMm({ x: 30, y: 10 }, mid)).toBeCloseTo(25, 3);
      expect(distanceMm({ x: 30, y: 10 }, v0)).toBeCloseTo(expectedVertexR, 3);
    }
  });
});
