import { describe, expect, it } from 'vitest';
import { blendTwoSurfaces, extendSurfaceEdge, fillBoundaryCurveLoop } from './scanSurfaceOps';
import type { ScanFittedSurfaceResult } from './scanSurfaceTypes';

function makePatch(offsetX = 0): ScanFittedSurfaceResult {
  return {
    mesh: { positions: new Float32Array(0), indices: new Uint32Array(0) },
    uvs: new Float32Array(0),
    grid: {
      gridU: 4,
      gridV: 4,
      originMm: { x: offsetX, y: 0, z: 0 },
      uAxis: { x: 1, y: 0, z: 0 },
      vAxis: { x: 0, y: 1, z: 0 },
      wAxis: { x: 0, y: 0, z: 1 },
      uMin: -5,
      uMax: 5,
      vMin: -5,
      vMax: 5,
      controlW: new Array<number>(16).fill(0),
    },
    rmsMm: 0,
    p95Mm: 0,
    maxMm: 0,
    withinTolPct: 100,
    triangleCount: 0,
  };
}

describe('scanSurfaceOps (F4.6)', () => {
  it('fills a closed 3D curve loop with G0/G1/G2 continuity', () => {
    const loop = Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2;
      return { x: Math.cos(a) * 10, y: Math.sin(a) * 10, z: 0 };
    });
    const g0 = fillBoundaryCurveLoop(loop, 'G0');
    const g2 = fillBoundaryCurveLoop(loop, 'G2');
    expect(g0.achievedContinuity).toBe('G0');
    expect(g2.achievedContinuity).toBe('G2');
    expect(g2.maxAngleDeg).toBeLessThan(g0.maxAngleDeg);
    expect(g2.triangleCount).toBeGreaterThan(20);
  });

  it('extends a fitted surface patch and expands its UV domain', () => {
    const base = makePatch(0);
    const ext = extendSurfaceEdge(base, 'all', 4, 'G2');
    expect(ext.achievedContinuity).toBe('G2');
    expect(ext.fitted.grid.uMin).toBe(-9);
    expect(ext.fitted.grid.uMax).toBe(9);
    expect(ext.fitted.triangleCount).toBe(242);
  });

  it('blends two adjacent surface patches with gap and tangent angle reporting', () => {
    const a = makePatch(0); // u spans -5..5
    const b = makePatch(14); // u spans 9..19 -> gap = 4 mm
    const blend = blendTwoSurfaces(a, b, 'G2', 0.5, 8);
    expect(blend.achievedContinuity).toBe('G2');
    expect(blend.gapMm).toBeCloseTo(4, 1);
    expect(blend.triangleCount).toBe(15 * 8 * 2);
    expect(blend.boundaryLoops3D.length).toBe(2);
  });
});
