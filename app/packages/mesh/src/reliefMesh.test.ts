import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RELIEF_MESH_OPTIONS,
  buildReliefPolygonMesh,
  faceCountOf,
  faceNormal,
  meshBounds,
  meshDiagnostics,
  resolveReliefGridDimensions,
  type DepthMapBuffer,
} from './index';

function makeStepDepth(w: number, h: number): DepthMapBuffer {
  const data = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      data[y * w + x] = x >= w * 0.25 && x <= w * 0.75 && y >= h * 0.25 && y <= h * 0.75 ? 1 : 0;
    }
  }
  return { width: w, height: h, data };
}

describe('buildReliefPolygonMesh', () => {
  it('builds a strictly watertight, manifold solid mesh with flat Z=0 bottom and expected bounds', () => {
    const depth = makeStepDepth(24, 16);
    const mesh = buildReliefPolygonMesh(depth, {
      ...DEFAULT_RELIEF_MESH_OPTIONS,
      widthMm: 150,
      heightMm: 100,
      reliefDepthMm: 7,
      baseThicknessMm: 11,
      gridCols: 30,
      gridRows: 20,
      smoothPasses: 0,
      borderStyle: 'flat',
      borderWidthMm: 5,
    });

    const diag = meshDiagnostics(mesh);
    expect(diag.watertight).toBe(true);
    expect(diag.boundaryEdgeCount).toBe(0);
    expect(diag.nonManifoldEdgeCount).toBe(0);
    expect(diag.inconsistentEdgeCount).toBe(0);
    expect(diag.degenerateFaceCount).toBe(0);

    const bounds = meshBounds(mesh);
    expect(bounds).not.toBeNull();
    expect(bounds?.min[0]).toBeCloseTo(-75, 4);
    expect(bounds?.max[0]).toBeCloseTo(75, 4);
    expect(bounds?.min[1]).toBeCloseTo(-50, 4);
    expect(bounds?.max[1]).toBeCloseTo(50, 4);
    expect(bounds?.min[2]).toBeCloseTo(0, 4);
    expect(bounds?.max[2]).toBeCloseTo(18, 4);

    // Top face outward normal is +Z, bottom face outward normal is -Z
    expect(faceNormal(mesh, 0)[2]).toBeGreaterThan(0.9);
    expect(faceNormal(mesh, faceCountOf(mesh) - 1)[2]).toBeCloseTo(-1, 4);
  });

  it('caps large grids within triangle budget and supports raised borders', () => {
    const capped = resolveReliefGridDimensions(600, 600);
    expect(
      2 * (capped.cols - 1) * (capped.rows - 1) + 6 * (capped.cols + capped.rows - 2),
    ).toBeLessThanOrEqual(490_000);
    const zeroDepth: DepthMapBuffer = { width: 8, height: 8, data: new Float32Array(64) };
    const raised = buildReliefPolygonMesh(zeroDepth, {
      ...DEFAULT_RELIEF_MESH_OPTIONS,
      gridCols: 16,
      gridRows: 12,
      reliefDepthMm: 5,
      baseThicknessMm: 8,
      borderStyle: 'raised',
      borderWidthMm: 4,
    });
    expect(meshDiagnostics(raised).watertight).toBe(true);
    expect(meshBounds(raised)?.max[2]).toBeCloseTo(13, 4);
  });
});
