import { describe, expect, it } from 'vitest';
import { evaluateCatmullClarkSurface } from './scanQuadFreeform';
import { runAutoSurfaceFit } from './scanAutoSurface';
import type { ScanMeshData } from './scanTypes';

function makeCurvedGridScan(nu = 12, nv = 12, span = 24): ScanMeshData {
  const verts: number[] = [];
  for (let i = 0; i < nu; i += 1) {
    const u = (i / (nu - 1) - 0.5) * span;
    for (let j = 0; j < nv; j += 1) {
      const v = (j / (nv - 1) - 0.5) * span;
      verts.push(u, v, Math.sin(u * 0.2) * 2.0 + Math.cos(v * 0.15) * 1.5);
    }
  }
  const tris: number[] = [];
  for (let i = 0; i < nu - 1; i += 1) {
    for (let j = 0; j < nv - 1; j += 1) {
      const a = i * nv + j;
      const b = (i + 1) * nv + j;
      const c = (i + 1) * nv + (j + 1);
      const d = i * nv + (j + 1);
      tris.push(a, b, c, a, c, d);
    }
  }
  return { positions: new Float32Array(verts), indices: new Uint32Array(tris) };
}

describe('scanAutoSurface (F4.5)', () => {
  it('fits coarse, medium, and fine presets with increasing quad density and editable QuadControlCage', () => {
    const scan = makeCurvedGridScan();
    const coarse = runAutoSurfaceFit({ mesh: scan, density: 'coarse', targetTolMm: 0.25 });
    const medium = runAutoSurfaceFit({ mesh: scan, density: 'medium', targetTolMm: 0.15 });
    const fine = runAutoSurfaceFit({ mesh: scan, density: 'fine', targetTolMm: 0.1 });

    expect(coarse.quadCount).toBe(25);
    expect(medium.quadCount).toBe(81);
    expect(fine.quadCount).toBe(169);
    expect(medium.editableCage.faces.length).toBeGreaterThan(coarse.editableCage.faces.length);
    expect(medium.rmsMm).toBeLessThan(1.0);

    const cageEval = evaluateCatmullClarkSurface(medium.editableCage, scan);
    expect(cageEval.triangleCount).toBeGreaterThan(0);
  });
});
