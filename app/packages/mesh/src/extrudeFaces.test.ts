import { describe, expect, it } from 'vitest';
import {
  createCubeMesh,
  extrudeFaces,
  faceCountOf,
  faceNormal,
  meshBounds,
  meshDiagnostics,
  vertexCountOf,
} from './index';

describe('extrudeFaces', () => {
  it('extrudes a cube face in region mode keeping the mesh watertight', () => {
    const cube = createCubeMesh(20, 20, 20, 1);
    const topIndex = Array.from({ length: faceCountOf(cube) }, (_, i) => i).find(
      (f) => faceNormal(cube, f)[2] > 0.9,
    );
    expect(topIndex).toBeDefined();
    if (topIndex === undefined) throw new Error('expected top face');
    const res = extrudeFaces(cube, [topIndex], { distanceMm: 10, direction: 'normal' });
    expect(faceCountOf(res.mesh)).toBe(10); // 6 base + 4 side quads
    expect(vertexCountOf(res.mesh)).toBe(12); // 8 base + 4 cap vertices
    expect(meshDiagnostics(res.mesh).watertight).toBe(true);
    expect(meshBounds(res.mesh)?.max[2]).toBeCloseTo(20, 4);
    expect(res.remap.faceMap[topIndex]).toBe(topIndex);
  });

  it('extrudes multiple faces as a region or independently (each)', () => {
    const cube = createCubeMesh(10, 10, 10, 2);
    const topFaces = Array.from({ length: faceCountOf(cube) }, (_, i) => i).filter(
      (f) => faceNormal(cube, f)[2] > 0.9,
    );
    expect(topFaces).toHaveLength(4);
    const region = extrudeFaces(cube, topFaces, {
      distanceMm: 5,
      direction: 'z',
      mode: 'region',
    });
    expect(meshDiagnostics(region.mesh).watertight).toBe(true);
    expect(faceCountOf(region.mesh)).toBe(faceCountOf(cube) + 8); // perimeter of 2x2 is 8 edges

    const each = extrudeFaces(cube, topFaces, {
      distanceMm: 5,
      direction: 'z',
      mode: 'each',
    });
    expect(faceCountOf(each.mesh)).toBe(faceCountOf(cube) + 16); // 4 faces * 4 walls
    expect(each.remap.faceMap[topFaces[0] ?? -1]).toBeGreaterThanOrEqual(0);
  });

  it('returns identity when no valid faces are selected', () => {
    const cube = createCubeMesh(10, 10, 10);
    const res = extrudeFaces(cube, [99], { distanceMm: 5 });
    expect(res.mesh).toBe(cube);
    expect(res.remap.faceMap.length).toBe(6);
  });
});
