import { describe, expect, it } from 'vitest';
import {
  DECIMATE_PRESET_RATIO,
  compactIndexedMesh,
  measureMeshDeviationMm,
  simplifyScanMesh,
} from './scanMeshopt';
import { parseAndAutoSimplifyScan } from './scanParsers';
import type { ScanMeshData } from './scanTypes';

function makeGridMesh(n: number): ScanMeshData {
  const posList: number[] = [];
  const idxList: number[] = [];
  for (let y = 0; y <= n; y += 1) {
    for (let x = 0; x <= n; x += 1) {
      const z = Math.sin(x * 0.4) * Math.cos(y * 0.4) * 2;
      posList.push(x * 2, y * 2, z);
    }
  }
  const stride = n + 1;
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      const a = y * stride + x;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idxList.push(a, b, d, a, d, c);
    }
  }
  return {
    positions: new Float32Array(posList),
    indices: new Uint32Array(idxList),
  };
}

function encodeMeshAsBinaryStl(mesh: ScanMeshData): Uint8Array {
  const triCount = mesh.indices.length / 3;
  const buf = new Uint8Array(84 + triCount * 50);
  const dv = new DataView(buf.buffer);
  dv.setUint32(80, triCount, true);
  let off = 84;
  for (let t = 0; t < triCount; t += 1) {
    off += 12;
    for (let v = 0; v < 3; v += 1) {
      const idx = (mesh.indices[t * 3 + v] ?? 0) * 3;
      dv.setFloat32(off, mesh.positions[idx] ?? 0, true);
      dv.setFloat32(off + 4, mesh.positions[idx + 1] ?? 0, true);
      dv.setFloat32(off + 8, mesh.positions[idx + 2] ?? 0, true);
      off += 12;
    }
    off += 2;
  }
  return buf;
}

describe('scanMeshopt', () => {
  it('simplifies indexed meshes via meshoptimizer and compacts unused vertices', async () => {
    const grid = makeGridMesh(16); // 512 tris
    const res = await simplifyScanMesh(grid, 128, 0.2);
    expect(res.usedMeshoptimizer).toBe(true);
    const outTris = res.mesh.indices.length / 3;
    expect(outTris).toBeLessThan(grid.indices.length / 3);
    expect(outTris).toBeGreaterThanOrEqual(4);
    expect(res.mesh.normals?.length).toBe(res.mesh.positions.length);

    const compacted = compactIndexedMesh(
      new Float32Array([0, 0, 0, 99, 99, 99, 10, 0, 0, 0, 10, 0]),
      new Uint32Array([0, 2, 3]),
    );
    expect(compacted.positions.length / 3).toBe(3);
  });

  it('auto-simplifies scans exceeding working limits while preserving original counts', async () => {
    const grid = makeGridMesh(12); // 288 tris, 169 verts
    const stlBytes = encodeMeshAsBinaryStl(grid);
    const parsed = await parseAndAutoSimplifyScan('dense.stl', stlBytes, 'mm', 1, {
      workingMaxPoints: 500,
      workingMaxTriangles: 100,
    });
    expect(parsed.format).toBe('stl');
    expect(parsed.autoSimplified).toBe(true);
    expect(parsed.originalTriangleCount).toBe(288);
    expect(parsed.cloud.mesh ? parsed.cloud.mesh.indices.length / 3 : 0).toBeLessThan(288);
  });

  it('supports presets, tolerance-bounded simplification, and BVH deviation report', async () => {
    expect(DECIMATE_PRESET_RATIO.low).toBeLessThan(DECIMATE_PRESET_RATIO.medium);
    expect(DECIMATE_PRESET_RATIO.medium).toBeLessThan(DECIMATE_PRESET_RATIO.high);

    const grid = makeGridMesh(16); // 512 tris
    const res = await simplifyScanMesh(grid, 180, 0.05, 0.5);
    expect(res.usedMeshoptimizer).toBe(true);

    const dev = measureMeshDeviationMm(grid, res.mesh, 0.5);
    expect(dev.sampleCount).toBeGreaterThan(0);
    expect(dev.maxErrorMm).toBeGreaterThanOrEqual(0);
    expect(dev.rmsErrorMm).toBeGreaterThanOrEqual(0);
    expect(dev.pctWithinTolerance).toBeGreaterThanOrEqual(0);
    expect(dev.pctWithinTolerance).toBeLessThanOrEqual(100);
  });
});
