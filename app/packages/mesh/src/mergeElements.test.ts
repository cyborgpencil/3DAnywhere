import { describe, expect, it } from 'vitest';
import {
  createCubeMesh,
  createPlaneMesh,
  faceCountOf,
  mergeVerticesAtCenter,
  mergeVerticesByDistance,
  polygonMeshFromTessellation,
  triangulate,
  vertexCountOf,
} from './index';

describe('mergeElements and convertBrep', () => {
  it('merges selected vertices at center and removes collapsed faces', () => {
    const plane = createPlaneMesh(20, 1);
    expect(vertexCountOf(plane)).toBe(4);
    const res = mergeVerticesAtCenter(plane, [0, 1]);
    expect(vertexCountOf(res.mesh)).toBe(3);
    expect(faceCountOf(res.mesh)).toBe(1);
    expect(res.remap.vertexMap[0]).toBe(res.remap.vertexMap[1]);
  });

  it('merges vertices by distance and reports removedCount', () => {
    const cube = createCubeMesh(0.2, 20, 20, 1);
    const res = mergeVerticesByDistance(cube, 0.5);
    expect(res.removedCount).toBe(4);
    expect(vertexCountOf(res.mesh)).toBe(4);
    expect(faceCountOf(res.mesh)).toBe(2);
  });

  it('converts tessellated triangles into a welded polygon mesh', () => {
    const cube = createCubeMesh(10, 10, 10, 1);
    const tri = triangulate(cube);
    // Duplicate vertices to simulate raw STL soup
    const soupPos = new Float32Array(tri.indices.length * 3);
    const soupIdx = new Uint32Array(tri.indices.length);
    for (let i = 0; i < tri.indices.length; i += 1) {
      const v = tri.indices[i] ?? 0;
      soupPos[i * 3] = cube.positionsMm[v * 3] ?? 0;
      soupPos[i * 3 + 1] = cube.positionsMm[v * 3 + 1] ?? 0;
      soupPos[i * 3 + 2] = cube.positionsMm[v * 3 + 2] ?? 0;
      soupIdx[i] = i;
    }
    const welded = polygonMeshFromTessellation(soupPos, soupIdx);
    expect(vertexCountOf(welded)).toBe(8);
    expect(faceCountOf(welded)).toBe(12);
  });
});
