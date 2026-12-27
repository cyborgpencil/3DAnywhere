import { describe, expect, it } from 'vitest';
import {
  applyQuadSymmetry,
  createQuadPatchFrom4Points,
  evaluateCatmullClarkSurface,
  extrudeQuadEdge,
  moveQuadVertex,
  seedQuadPatchOnScan,
  toggleQuadEdgeCrease,
} from './scanQuadFreeform';
import type { ScanMeshData } from './scanTypes';

function makeFlatPlateMesh(size = 20): ScanMeshData {
  const h = size * 0.5;
  const positions = new Float32Array([-h, -h, 0, h, -h, 0, h, h, 0, -h, h, 0]);
  const indices = new Uint32Array([0, 1, 2, 0, 2, 3]);
  return { positions, indices, normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]) };
}

describe('scanQuadFreeform (F4.4)', () => {
  it('creates a 4-pt quad patch, extrudes an edge, moves a vertex, and toggles creases', () => {
    const base = createQuadPatchFrom4Points([
      { x: 0, y: 0, z: 0 },
      { x: 10, y: 0, z: 0 },
      { x: 10, y: 10, z: 0 },
      { x: 0, y: 10, z: 0 },
    ]);
    expect(base.faces.length).toBe(1);
    expect(base.edges.length).toBe(4);

    const extruded = extrudeQuadEdge(base, 0, 6);
    expect(extruded.faces.length).toBe(2);
    expect(extruded.vertices.length).toBe(6);

    const moved = moveQuadVertex(extruded, 2, { x: 11, y: 11, z: 2 });
    expect(moved.vertices[2]?.position.z).toBe(2);

    const creased = toggleQuadEdgeCrease(moved, 0);
    expect(creased.edges[0]?.crease).toBe(true);
    expect(toggleQuadEdgeCrease(creased, 0).edges[0]?.crease).toBe(false);
  });

  it('applies X symmetry mirroring and evaluates Catmull-Clark subdivision with BVH RMS', () => {
    const base = createQuadPatchFrom4Points(
      [
        { x: 2, y: 0, z: 0 },
        { x: 8, y: 0, z: 0 },
        { x: 8, y: 8, z: 0 },
        { x: 2, y: 8, z: 0 },
      ],
      { symmetryAxis: 'X', subdivLevels: 2 },
    );
    const creased = toggleQuadEdgeCrease(base, 0);
    const sym = applyQuadSymmetry(creased);
    expect(sym.faces.length).toBe(2);
    expect(sym.vertices.length).toBe(8);
    expect(sym.edges.filter((e) => e.crease).length).toBe(2);

    const evalRes = evaluateCatmullClarkSurface(creased, makeFlatPlateMesh(30));
    expect(evalRes.quadCount).toBe(32); // 2 faces * 4^2
    expect(evalRes.triangleCount).toBe(64);
    expect(evalRes.rmsMm).toBeLessThan(0.05);
  });

  it('seeds a valid quad patch onto a scan mesh', () => {
    const mesh = makeFlatPlateMesh(20);
    const seeded = seedQuadPatchOnScan(mesh, undefined, 'closest');
    expect(seeded.faces.length).toBe(1);
    expect(seeded.vertices.length).toBe(4);
    const res = evaluateCatmullClarkSurface(seeded, mesh);
    expect(res.triangleCount).toBeGreaterThan(0);
  });
});
