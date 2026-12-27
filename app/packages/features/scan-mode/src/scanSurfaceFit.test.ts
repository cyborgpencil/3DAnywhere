import { describe, expect, it } from 'vitest';
import {
  evaluateSurfaceGridPoint,
  fitOrganicSurfacePatch,
  projectWorldPointToSurfaceUv,
} from './scanSurfaceFit';
import type { ScanMeshData } from './scanTypes';

function makeAsymmetricDomeMesh(nx = 20, ny = 20, span = 28): ScanMeshData {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let iy = 0; iy <= ny; iy += 1) {
    const y = (iy / ny - 0.5) * span;
    for (let ix = 0; ix <= nx; ix += 1) {
      const x = (ix / nx - 0.5) * span;
      // Deliberate 1.0 mm asymmetry along X so we verify non-symmetric patch recovery.
      const z = 5 * Math.exp(-(((x - 1.0) ** 2 + y ** 2) / 130)) + 0.08 * x;
      pos.push(x, y, z);
    }
  }
  const stride = nx + 1;
  for (let iy = 0; iy < ny; iy += 1) {
    for (let ix = 0; ix < nx; ix += 1) {
      const a = iy * stride + ix;
      idx.push(a, a + 1, a + stride + 1, a, a + stride + 1, a + stride);
    }
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

describe('scanSurfaceFit (F4.2)', () => {
  it('fits an asymmetric organic dome with p95 <= 0.10 mm and extends past the selection', () => {
    const mesh = makeAsymmetricDomeMesh();
    const fitted = fitOrganicSurfacePatch({
      mesh,
      smoothness: 25,
      autoFit: true,
      targetTolMm: 0.1,
      extensionPct: 12,
      tessU: 16,
      tessV: 16,
    });
    expect(fitted.p95Mm).toBeLessThanOrEqual(0.1);
    expect(fitted.withinTolPct).toBeGreaterThanOrEqual(95);
    expect(fitted.triangleCount).toBe(16 * 16 * 2);
    expect(fitted.grid.uMax - fitted.grid.uMin).toBeGreaterThan(28);

    // Round-trip UV projection back onto surface grid.
    const sample = evaluateSurfaceGridPoint(fitted.grid, 0.4, 0.6);
    const uv = projectWorldPointToSurfaceUv(fitted.grid, sample);
    expect(uv.x).toBeCloseTo(0.4, 3);
    expect(uv.y).toBeCloseTo(0.6, 3);
  });

  it('trades deviation against smoothness (higher smoothness increases RMS error)', () => {
    const mesh = makeAsymmetricDomeMesh(18, 18, 28);
    const detailed = fitOrganicSurfacePatch({
      mesh,
      smoothness: 5,
      autoFit: false,
      tessU: 14,
      tessV: 14,
    });
    const smooth = fitOrganicSurfacePatch({
      mesh,
      smoothness: 95,
      autoFit: false,
      tessU: 14,
      tessV: 14,
    });
    expect(smooth.rmsMm).toBeGreaterThan(detailed.rmsMm);
  });
});
