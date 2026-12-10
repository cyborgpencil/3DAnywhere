import { describe, expect, it } from 'vitest';
import {
  MeshError,
  checkTriangleBudget,
  createCubeMesh,
  createCylinderMesh,
  createPlaneMesh,
  createPolygonMesh,
  createSphereMesh,
  faceCountOf,
  faceNormal,
  fromTriangles,
  meshBounds,
  triangleCountOf,
  triangulate,
  vertexCountOf,
} from './index';

describe('polygon mesh basics', () => {
  it('keeps quads and n-gons intact and counts their triangles', () => {
    const cube = createCubeMesh(10, 20, 30);
    expect(vertexCountOf(cube)).toBe(8);
    expect(faceCountOf(cube)).toBe(6);
    expect(triangleCountOf(cube)).toBe(12);
    const cyl = createCylinderMesh(10, 10, 8);
    expect(faceCountOf(cyl)).toBe(10);
    expect(triangleCountOf(cyl)).toBe(8 * 2 + 2 * 6);
  });

  it('triangulates faces and maps every triangle back to its face', () => {
    const cube = createCubeMesh(1, 1, 1);
    const tris = triangulate(cube);
    expect(tris.indices.length).toBe(36);
    expect([...tris.triToFace]).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
    const cyl = createCylinderMesh(10, 4, 9);
    const capTris = triangulate(cyl);
    expect(capTris.triToFace.length).toBe(triangleCountOf(cyl));
    expect(capTris.triToFace.filter((f) => f === 9).length).toBe(7);
  });

  it('ear-clips a concave n-gon without covering the notch', () => {
    // L-shaped hexagon in the XY plane, counter-clockwise.
    const p = Float32Array.from([0, 0, 0, 2, 0, 0, 2, 1, 0, 1, 1, 0, 1, 2, 0, 0, 2, 0]);
    const mesh = createPolygonMesh(
      p,
      Uint32Array.from([0, 6]),
      Uint32Array.from([0, 1, 2, 3, 4, 5]),
    );
    const tris = triangulate(mesh);
    expect(tris.indices.length).toBe(12);
    let area = 0;
    for (let t = 0; t < tris.indices.length; t += 3) {
      const [a, b, c] = [tris.indices[t] ?? 0, tris.indices[t + 1] ?? 0, tris.indices[t + 2] ?? 0];
      const ax = p[a * 3] ?? 0;
      const ay = p[a * 3 + 1] ?? 0;
      const bx = p[b * 3] ?? 0;
      const by = p[b * 3 + 1] ?? 0;
      const cx = p[c * 3] ?? 0;
      const cy = p[c * 3 + 1] ?? 0;
      area += ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / 2;
    }
    expect(area).toBeCloseTo(3, 5);
  });

  it('computes face normals and bounds', () => {
    const plane = createPlaneMesh(10, 2);
    expect(faceCountOf(plane)).toBe(4);
    expect(faceNormal(plane, 0)).toEqual([0, 0, 1]);
    expect(meshBounds(plane)).toEqual({ min: [-5, -5, 0], max: [5, 5, 0] });
    const sphere = createSphereMesh(10, 6, 8);
    expect(meshBounds(sphere)?.max[2]).toBeCloseTo(5, 5);
  });

  it('wraps triangle soups and rejects invalid input', () => {
    const mesh = fromTriangles(
      Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]),
      Uint32Array.from([0, 1, 2]),
    );
    expect(faceCountOf(mesh)).toBe(1);
    expect(() => fromTriangles(new Float32Array(9), Uint32Array.from([0, 1]))).toThrow(MeshError);
    expect(() =>
      createPolygonMesh(new Float32Array(9), Uint32Array.from([0, 3]), Uint32Array.from([0, 1, 5])),
    ).toThrow(MeshError);
    expect(() =>
      createPolygonMesh(
        Float32Array.from([NaN, 0, 0, 1, 0, 0, 0, 1, 0]),
        Uint32Array.from([0, 3]),
        Uint32Array.from([0, 1, 2]),
      ),
    ).toThrow(MeshError);
    expect(() =>
      createPolygonMesh(new Float32Array(9), Uint32Array.from([0, 2]), Uint32Array.from([0, 1])),
    ).toThrow(MeshError);
  });

  it('classifies triangle budgets', () => {
    expect(checkTriangleBudget(100)).toBe('ok');
    expect(checkTriangleBudget(500_001)).toBe('warn');
    expect(checkTriangleBudget(2_000_001)).toBe('refuse');
  });
});
