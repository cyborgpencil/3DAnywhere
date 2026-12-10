import { describe, expect, it } from 'vitest';
import { createCubeMesh, deleteMeshElements, faceCountOf, vertexCountOf } from './index';

describe('deleteMeshElements', () => {
  it('deletes faces and keeps remaining faces intact with valid remap', () => {
    const cube = createCubeMesh(10, 10, 10, 1);
    const res = deleteMeshElements(cube, 'face', [0]);
    expect(faceCountOf(res.mesh)).toBe(5);
    expect(vertexCountOf(res.mesh)).toBe(8);
    expect(res.remap.faceMap[0]).toBe(-1);
    expect(res.remap.faceMap[1]).toBe(0);
  });

  it('deletes an edge by dissolving its adjacent faces', () => {
    const cube = createCubeMesh(10, 10, 10, 1);
    const res = deleteMeshElements(cube, 'edge', [0]);
    expect(faceCountOf(res.mesh)).toBe(4);
  });

  it('deletes a vertex and prunes its incident faces', () => {
    const cube = createCubeMesh(10, 10, 10, 1);
    const res = deleteMeshElements(cube, 'vertex', [0]);
    expect(faceCountOf(res.mesh)).toBe(3);
    expect(vertexCountOf(res.mesh)).toBe(7);
    expect(res.remap.vertexMap[0]).toBe(-1);
  });
});
