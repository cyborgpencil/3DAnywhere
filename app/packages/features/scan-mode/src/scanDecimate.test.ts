import { describe, expect, it } from 'vitest';
import { buildSampleScanPly, parseScanBytes } from './scanParsers';
import { decimateMesh, isotropicRemesh, voxelDecimatePoints } from './scanDecimate';

describe('scanDecimate', () => {
  it('voxel-decimates point clouds to reduce density while retaining colors and normals', () => {
    const sample = parseScanBytes('sample.ply', buildSampleScanPly(), 'mm').cloud;
    const dec = voxelDecimatePoints(sample.positions, sample.normals, sample.colors, 120);
    expect(dec.pointCount).toBeLessThan(sample.pointCount);
    expect(dec.pointCount).toBeGreaterThan(20);
    expect(dec.normals?.length).toBe(dec.pointCount * 3);
    expect(dec.colors?.length).toBe(dec.pointCount * 3);
  });

  it('decimates and isotropically remeshes triangle meshes cleanly', () => {
    // 2x2 subdivided planar grid = 9 verts, 8 triangles
    const positions = new Float32Array([
      0, 0, 0, 10, 0, 0, 20, 0, 0, 0, 10, 0, 10, 10, 0, 20, 10, 0, 0, 20, 0, 10, 20, 0, 20, 20, 0,
    ]);
    const indices = new Uint32Array([
      0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4, 3, 4, 7, 3, 7, 6, 4, 5, 8, 4, 8, 7,
    ]);
    const mesh = { positions, indices };

    const decimated = decimateMesh(mesh, 4);
    expect(decimated.indices.length / 3).toBeLessThan(8);
    expect(decimated.indices.length / 3).toBeGreaterThanOrEqual(2);
    expect(decimated.normals?.length).toBe(decimated.positions.length);

    const remeshed = isotropicRemesh(mesh, 6);
    expect(remeshed.indices.length / 3).toBeGreaterThan(8);
    expect(remeshed.normals?.length).toBe(remeshed.positions.length);
  });
});
