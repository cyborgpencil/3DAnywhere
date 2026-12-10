import { describe, expect, it } from 'vitest';
import {
  MeshError,
  createCubeMesh,
  createPolygonMesh,
  faceCountOf,
  meshDiagnostics,
  subdivideMesh,
  triangleCountOf,
} from './index';

describe('subdivideMesh', () => {
  it('subdivides a cube cleanly (1 cut -> 24 quads, watertight)', () => {
    const cube = createCubeMesh(20, 20, 20, 1);
    const res = subdivideMesh(cube, { cuts: 1, smoothness: 0 });
    expect(faceCountOf(res.mesh)).toBe(24);
    expect(triangleCountOf(res.mesh)).toBe(48);
    expect(res.warning).toBe(false);
    expect(meshDiagnostics(res.mesh).watertight).toBe(true);
  });

  it('applies smoothing when smoothness > 0', () => {
    const cube = createCubeMesh(20, 20, 20, 1);
    const flat = subdivideMesh(cube, { cuts: 1, smoothness: 0 });
    const smooth = subdivideMesh(cube, { cuts: 1, smoothness: 0.5 });
    expect(smooth.mesh.positionsMm[0]).not.toBeCloseTo(flat.mesh.positionsMm[0] ?? 0, 3);
  });

  it('throws MeshError too-large when projected triangles exceed the 2M hard cap', () => {
    // 100k quads with cuts=4 -> 25 * 100k = 2.5M quads = 5M triangles (> 2M cap)
    const big = createCubeMesh(10, 10, 10, 129); // 6 * 129^2 = 99,846 quads
    expect(() => subdivideMesh(big, { cuts: 4 })).toThrow(MeshError);
  });

  it('keeps a cube watertight when subdividing only a subset of faces (no T-junctions)', () => {
    const cube = createCubeMesh(20, 20, 20, 1);
    const res = subdivideMesh(cube, { faceIndices: [0], cuts: 1 });
    expect(faceCountOf(res.mesh)).toBe(9); // 4 child quads on face 0 + 5 adjacent faces
    expect(meshDiagnostics(res.mesh).watertight).toBe(true);
  });

  it('subdivides triangle meshes cleanly', () => {
    const tri = createPolygonMesh(
      new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]),
      new Uint32Array([0, 3]),
      new Uint32Array([0, 1, 2]),
    );
    const res = subdivideMesh(tri, { cuts: 1 });
    expect(faceCountOf(res.mesh)).toBe(4);
  });
});
