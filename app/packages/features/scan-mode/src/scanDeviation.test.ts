import { describe, expect, it } from 'vitest';
import { computeDeviationHeatmap, probeDeviationAtPoint } from './scanDeviation';
import type { ScanMeshData } from './scanTypes';

function makeClosedBox(size: number, cx = 0, cy = 0, cz = 0): ScanMeshData {
  const h = size * 0.5;
  const v = [
    cx - h,
    cy - h,
    cz - h,
    cx + h,
    cy - h,
    cz - h,
    cx + h,
    cy + h,
    cz - h,
    cx - h,
    cy + h,
    cz - h,
    cx - h,
    cy - h,
    cz + h,
    cx + h,
    cy - h,
    cz + h,
    cx + h,
    cy + h,
    cz + h,
    cx - h,
    cy + h,
    cz + h,
  ];
  const idx = [
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 0, 4, 7, 0, 7, 3, 1, 2,
    6, 1, 6, 5,
  ];
  return { positions: new Float32Array(v), indices: new Uint32Array(idx) };
}

function makeOpenPlane(size: number, z = 0): ScanMeshData {
  const h = size * 0.5;
  return {
    positions: new Float32Array([-h, -h, z, h, -h, z, h, h, z, -h, h, z]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  };
}

describe('scanDeviation (F6.1)', () => {
  it('computes signed outside/inside distances on closed boxes and agrees with single-point probe', () => {
    const target = makeClosedBox(20);
    const outer = makeClosedBox(21); // +0.5 mm on every face
    const inner = makeClosedBox(19); // -0.5 mm on every face

    const devOut = computeDeviationHeatmap(outer, target, { toleranceMm: 0.25 });
    expect(devOut.signedMode).toBe('signed');
    expect(devOut.warning).toBeNull();
    expect(devOut.minMm).toBeGreaterThan(0.45);
    expect(devOut.maxMm).toBeGreaterThan(0.8); // corners ~sqrt(3)*0.5
    expect(devOut.withinTolPct).toBe(0);

    const devIn = computeDeviationHeatmap(inner, target, { toleranceMm: 0.25 });
    expect(devIn.signedMode).toBe('signed');
    expect(devIn.maxMm).toBeLessThan(-0.45);

    const probe = probeDeviationAtPoint({ x: 0, y: 0, z: 10.5 }, target);
    expect(probe.signedMode).toBe('signed');
    expect(Math.abs(probe.valueMm - 0.5)).toBeLessThan(0.01);

    const probeIn = probeDeviationAtPoint({ x: 0, y: 0, z: 9.5 }, target);
    expect(Math.abs(probeIn.valueMm - -0.5)).toBeLessThan(0.01);
  });

  it('falls back to unsigned distance with an explicit warning for open target scans', () => {
    const target = makeOpenPlane(20, 0);
    const src = makeOpenPlane(20, -1.2);
    const res = computeDeviationHeatmap(src, target, { toleranceMm: 0.5 });
    expect(res.signedMode).toBe('unsigned-open');
    expect(res.minMm).toBeCloseTo(1.2, 2);
    expect(res.maxMm).toBeCloseTo(1.2, 2);
    expect(res.warning).toMatch(/Open reference mesh/);
  });

  it('restricts deviation stats to the selected triangle region only', () => {
    const target = makeClosedBox(20);
    const mixed: ScanMeshData = {
      positions: new Float32Array([
        // Tri 0 on z = 10.1 (within tol 0.25)
        -2, -2, 10.1, 2, -2, 10.1, 0, 2, 10.1,
        // Tri 1 on z = 15.0 (far out of tol)
        -2, -2, 15.0, 2, -2, 15.0, 0, 2, 15.0,
      ]),
      indices: new Uint32Array([0, 1, 2, 3, 4, 5]),
    };
    const allRes = computeDeviationHeatmap(mixed, target, { toleranceMm: 0.25 });
    expect(allRes.withinTolPct).toBeCloseTo(50, 1);

    const regionRes = computeDeviationHeatmap(mixed, target, {
      toleranceMm: 0.25,
      sourceTriangleFilter: new Set([0]),
    });
    expect(regionRes.sampleCount).toBe(3);
    expect(regionRes.withinTolPct).toBeCloseTo(100, 1);
  });
});
