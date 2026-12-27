import { describe, expect, it } from 'vitest';
import { computeClearanceAndInterference, computeWallThicknessHeatmap } from './scanClearanceCheck';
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

function makeHollowCollar(outerR = 15, innerR = 8, height = 20, segs = 48): ScanMeshData {
  const verts: number[] = [];
  const indices: number[] = [];
  const addQuad = (a: number[], b: number[], c: number[], d: number[]) => {
    const base = verts.length / 3;
    verts.push(...a, ...b, ...c, ...d);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const ox0 = Math.cos(a0) * outerR;
    const oy0 = Math.sin(a0) * outerR;
    const ox1 = Math.cos(a1) * outerR;
    const oy1 = Math.sin(a1) * outerR;
    const ix0 = Math.cos(a0) * innerR;
    const iy0 = Math.sin(a0) * innerR;
    const ix1 = Math.cos(a1) * innerR;
    const iy1 = Math.sin(a1) * innerR;
    const zm = height * 0.5;
    addQuad([ox0, oy0, 0], [ox1, oy1, 0], [ox1, oy1, zm], [ox0, oy0, zm]);
    addQuad([ox0, oy0, zm], [ox1, oy1, zm], [ox1, oy1, height], [ox0, oy0, height]);
    addQuad([ix1, iy1, 0], [ix0, iy0, 0], [ix0, iy0, zm], [ix1, iy1, zm]);
    addQuad([ix1, iy1, zm], [ix0, iy0, zm], [ix0, iy0, height], [ix1, iy1, height]);
    addQuad([ox0, oy0, height], [ox1, oy1, height], [ix1, iy1, height], [ix0, iy0, height]);
    addQuad([ix0, iy0, 0], [ix1, iy1, 0], [ox1, oy1, 0], [ox0, oy0, 0]);
  }
  return { positions: new Float32Array(verts), indices: new Uint32Array(indices) };
}

describe('scanClearanceCheck (F6.2)', () => {
  it('detects interference, low clearance, and positive overlap volume between closed solids', () => {
    const a = makeClosedBox(8, 0, 0, 0);
    const b = makeClosedBox(10, 6, 0, 0); // A's +X face (x=4, y=±4, z=±4) sits strictly inside B (x=1..11, y=±5, z=±5)
    const res = computeClearanceAndInterference(a, b, { targetClearanceMm: 0.5 });
    expect(res.bothClosed).toBe(true);
    expect(res.interferenceVertexCount).toBeGreaterThan(0);
    expect(res.minClearanceMm).toBeLessThan(0);
    expect(res.estimatedIntersectionVolumeMm3).toBeGreaterThan(100);
    expect(res.estimatedIntersectionVolumeMm3).toBeLessThan(300);
  });

  it('reports penetration using local normals with an uncertain-open warning for open scans', () => {
    const openRef: ScanMeshData = {
      positions: new Float32Array([-10, -10, 0, 10, -10, 0, 10, 10, 0, -10, 10, 0]),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    };
    const part = makeClosedBox(4, 0, 0, 1.5); // bottom sits at z = -0.5 -> penetrates z = 0
    const res = computeClearanceAndInterference(part, openRef, { targetClearanceMm: 1.0 });
    expect(res.targetClosed).toBe(false);
    expect(res.bothClosed).toBe(false);
    expect(res.interferenceVertexCount).toBeGreaterThan(0);
    expect(res.uncertainOpenCount).toBeGreaterThan(0);
    expect(res.warning).toMatch(/Open reference scan/);
  });

  it('measures hollow open-bore collar radial wall thickness accurately via inward rays', () => {
    const collar = makeHollowCollar(15, 8, 20, 48); // exact radial wall = 7.0 mm
    const failRes = computeWallThicknessHeatmap(collar, { minWallMm: 8.0 });
    expect(failRes.sampleCount).toBeGreaterThan(0);
    expect(failRes.minThicknessMm).toBeGreaterThan(6.8);
    expect(failRes.minThicknessMm).toBeLessThan(7.2);
    expect(failRes.thinPct).toBeGreaterThan(30);

    const passRes = computeWallThicknessHeatmap(collar, { minWallMm: 6.0 });
    expect(passRes.thinVertexCount).toBe(0);
    expect(passRes.thinPct).toBe(0);
  });
});
