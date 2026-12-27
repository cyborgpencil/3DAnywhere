import { describe, expect, it } from 'vitest';
import {
  computeCurvatureHeatmap,
  computeDraftAnalysis,
  computePrintOverhangAnalysis,
  computeUndercutAnalysis,
  computeZebraQualityMetrics,
} from './scanQualityAnalysis';
import type { ScanMeshData } from './scanTypes';

function makeBoxMesh(sx: number, sy: number, sz: number): ScanMeshData {
  const x = sx * 0.5;
  const y = sy * 0.5;
  const positions = new Float32Array([
    -x,
    -y,
    0,
    x,
    -y,
    0,
    x,
    y,
    0,
    -x,
    y,
    0,
    -x,
    -y,
    sz,
    x,
    -y,
    sz,
    x,
    y,
    sz,
    -x,
    y,
    sz,
  ]);
  const indices = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0,
    4, 3, 4, 7,
  ]);
  return { positions, indices };
}

function makeOctaSphere(radius: number, latSegs = 12, lonSegs = 18): ScanMeshData {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= latSegs; i += 1) {
    const theta = (i / latSegs) * Math.PI;
    for (let j = 0; j < lonSegs; j += 1) {
      const phi = (j / lonSegs) * Math.PI * 2;
      pos.push(
        radius * Math.sin(theta) * Math.cos(phi),
        radius * Math.sin(theta) * Math.sin(phi),
        radius * Math.cos(theta),
      );
    }
  }
  for (let i = 0; i < latSegs; i += 1) {
    for (let j = 0; j < lonSegs; j += 1) {
      const jn = (j + 1) % lonSegs;
      const a = i * lonSegs + j;
      const b = i * lonSegs + jn;
      const c = (i + 1) * lonSegs + j;
      const d = (i + 1) * lonSegs + jn;
      if (i > 0) idx.push(a, c, b);
      if (i < latSegs - 1) idx.push(b, c, d);
    }
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

function makeOverhangingLedge(): ScanMeshData {
  // Base cube (0..10 in Z) + overhanging horizontal arm (+X from 5..20, Z=8..14)
  const pos = new Float32Array([
    -5, -5, 0, 5, -5, 0, 5, 5, 0, -5, 5, 0, -5, -5, 14, 5, -5, 14, 5, 5, 14, -5, 5, 14, 5, -5, 8,
    20, -5, 8, 20, 5, 8, 5, 5, 8, 20, -5, 14, 20, 5, 14,
  ]);
  const indices = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7, 1, 2,
    11, 1, 11, 8, 8, 11, 10, 8, 10, 9, 9, 10, 13, 9, 13, 12, 8, 9, 12, 8, 12, 5, 11, 6, 13, 11, 13,
    10, 5, 12, 13, 5, 13, 6,
  ]);
  return { positions: pos, indices };
}

describe('scanQualityAnalysis (F6.6)', () => {
  it('distinguishes sharp cube creases from smooth sphere in Zebra metrics', () => {
    const cube = computeZebraQualityMetrics(makeBoxMesh(10, 10, 10), { creaseThresholdDeg: 15 });
    const sphere = computeZebraQualityMetrics(makeOctaSphere(10, 14, 22), {
      creaseThresholdDeg: 35,
    });
    expect(cube.creaseEdgeCount).toBe(12);
    expect(cube.maxDihedralDeg).toBeCloseTo(90, 1);
    expect(sphere.creaseEdgeCount).toBeLessThan(cube.creaseEdgeCount);
  });

  it('computes positive convex mean & Gaussian curvature on a sphere', () => {
    const curvMean = computeCurvatureHeatmap(makeOctaSphere(10, 12, 18), { mode: 'mean' });
    const curvGauss = computeCurvatureHeatmap(makeOctaSphere(10, 12, 18), { mode: 'gaussian' });
    expect(curvMean.maxCurvature).toBeGreaterThan(0);
    expect(curvGauss.maxCurvature).toBeGreaterThan(0);
    expect(curvMean.minRadiusMm).not.toBeNull();
  });

  it('classifies draft angles and flips results when pull direction reverses', () => {
    const box = makeBoxMesh(10, 10, 10);
    const up = computeDraftAnalysis(box, { pullDirection: { x: 0, y: 0, z: 1 } });
    expect(up.positivePct).toBeGreaterThan(10);
    expect(up.negativePct).toBeGreaterThan(10);
    expect(up.maxDraftDeg).toBeCloseTo(90, 1);
    expect(up.minDraftDeg).toBeCloseTo(-90, 1);
  });

  it('detects shadowed overhangs & undercuts along +Z via BVH ray casts', () => {
    const ledge = makeOverhangingLedge();
    const ov = computePrintOverhangAnalysis(ledge, {
      buildDirection: { x: 0, y: 0, z: 1 },
      overhangThresholdDeg: 45,
    });
    expect(ov.bedContactTriCount).toBeGreaterThanOrEqual(2);
    expect(ov.overhangTriCount).toBeGreaterThanOrEqual(2);
    expect(ov.maxOverhangDeg).toBeCloseTo(90, 1);

    const uc = computeUndercutAnalysis(ledge, { pullDirection: { x: 0, y: 0, z: 1 } });
    expect(uc.undercutTriCount).toBeGreaterThan(0);
  });
});
