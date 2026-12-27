import { describe, expect, it } from 'vitest';
import type { ScanMeshData } from './scanTypes';
import { applyVariableOffsetRelief } from './scanVariableOffset';

function makeFlatGridPatch(nx = 8, ny = 8, size = 20): ScanMeshData {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let iy = 0; iy <= ny; iy += 1) {
    for (let ix = 0; ix <= nx; ix += 1) {
      pos.push((ix / nx - 0.5) * size, (iy / ny - 0.5) * size, 0);
    }
  }
  const stride = nx + 1;
  for (let iy = 0; iy < ny; iy += 1) {
    for (let ix = 0; ix < nx; ix += 1) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

describe('scanVariableOffset (F5.3)', () => {
  it('applies local gap and thickness relief zones into a closed manifold solid', () => {
    const patch = makeFlatGridPatch(10, 10, 20);
    const res = applyVariableOffsetRelief(patch, {
      baseOffsetMm: 0.2,
      baseThicknessMm: 2.0,
      minThicknessMm: 0.8,
      direction: 'outside',
      laplacianIters: 4,
      zones: [
        {
          id: 'z1',
          centerMm: { x: 0, y: 0, z: 0 },
          radiusMm: 5,
          deltaMm: 1.0,
          pressure: 1,
          mode: 'gap',
        },
        {
          id: 'z2',
          centerMm: { x: 4, y: 0, z: 0 },
          radiusMm: 5,
          deltaMm: 0.8,
          pressure: 1,
          mode: 'thickness',
        },
      ],
    });
    expect(res.watertight).toBe(true);
    expect(res.boundaryEdgeCount).toBe(0);
    expect(res.nonManifoldEdgeCount).toBe(0);
    expect(res.volumeMm3).toBeGreaterThan(0);
    expect(res.maxLocalGapMm).toBeGreaterThan(0.5);
    expect(res.maxLocalThicknessMm).toBeGreaterThan(2.2);
    expect(res.vertexColors.length).toBeGreaterThan(0);
    expect(res.legendStops.length).toBe(3);
  });

  it('enforces minimum thickness floor strictly under negative relief', () => {
    const patch = makeFlatGridPatch(6, 6, 16);
    const res = applyVariableOffsetRelief(patch, {
      baseOffsetMm: 0,
      baseThicknessMm: 1.5,
      minThicknessMm: 0.9,
      direction: 'outside',
      laplacianIters: 2,
      zones: [
        {
          id: 'thin',
          centerMm: { x: 0, y: 0, z: 0 },
          radiusMm: 8,
          deltaMm: -5.0,
          pressure: 1,
          mode: 'thickness',
        },
      ],
    });
    expect(res.minLocalThicknessMm).toBeCloseTo(0.9, 4);
    expect(res.watertight).toBe(true);
  });

  it('smooths scalar relief peaks when Laplacian iterations increase', () => {
    const patch = makeFlatGridPatch(8, 8, 20);
    const sharp = applyVariableOffsetRelief(patch, {
      baseOffsetMm: 0,
      baseThicknessMm: 2.0,
      minThicknessMm: 0.5,
      direction: 'outside',
      laplacianIters: 0,
      zones: [{ id: 'pk', centerMm: { x: 0, y: 0, z: 0 }, radiusMm: 3, deltaMm: 2.0, mode: 'gap' }],
    });
    const smooth = applyVariableOffsetRelief(patch, {
      baseOffsetMm: 0,
      baseThicknessMm: 2.0,
      minThicknessMm: 0.5,
      direction: 'outside',
      laplacianIters: 10,
      zones: [{ id: 'pk', centerMm: { x: 0, y: 0, z: 0 }, radiusMm: 3, deltaMm: 2.0, mode: 'gap' }],
    });
    expect(smooth.maxLocalGapMm).toBeLessThan(sharp.maxLocalGapMm);
    expect(smooth.watertight).toBe(true);
  });
});
