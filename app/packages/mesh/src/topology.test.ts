import { describe, expect, it } from 'vitest';
import {
  boundaryEdges,
  buildEdgeTable,
  createCubeMesh,
  createPlaneMesh,
  createPolygonMesh,
  createSphereMesh,
  edgeCountOf,
  edgeLoop,
  facesOfEdge,
  meshDiagnostics,
  vertexFaces,
  weldVertices,
  faceCountOf,
  vertexCountOf,
} from './index';

describe('mesh topology', () => {
  it('finds every cube edge shared by exactly two faces', () => {
    const cube = createCubeMesh(10, 10, 10);
    const table = buildEdgeTable(cube);
    expect(edgeCountOf(table)).toBe(12);
    for (let e = 0; e < 12; e += 1) expect(facesOfEdge(table, e).length).toBe(2);
    expect(boundaryEdges(table)).toEqual([]);
  });

  it('reports a watertight cube, a closed sphere and an open plane', () => {
    expect(meshDiagnostics(createCubeMesh(1, 1, 1, 2)).watertight).toBe(true);
    expect(meshDiagnostics(createSphereMesh(10, 6, 8)).watertight).toBe(true);
    const plane = meshDiagnostics(createPlaneMesh(10, 2));
    expect(plane.watertight).toBe(false);
    expect(plane.boundaryEdgeCount).toBe(8);
    expect(plane.faceCount).toBe(4);
  });

  it('detects non-manifold edges, flipped winding and degenerate faces', () => {
    const p = Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 1]);
    const fin = createPolygonMesh(
      p,
      Uint32Array.from([0, 3, 6, 9]),
      Uint32Array.from([0, 1, 2, 0, 1, 3, 0, 1, 4]),
    );
    expect(meshDiagnostics(fin).nonManifoldEdgeCount).toBe(1);
    const flipped = createPolygonMesh(
      Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]),
      Uint32Array.from([0, 3, 6]),
      Uint32Array.from([0, 1, 2, 1, 2, 3]),
    );
    expect(meshDiagnostics(flipped).inconsistentEdgeCount).toBe(1);
    const pinched = createPolygonMesh(
      new Float32Array(9),
      Uint32Array.from([0, 3]),
      Uint32Array.from([0, 1, 1]),
    );
    expect(meshDiagnostics(pinched).degenerateFaceCount).toBe(1);
  });

  it('builds vertex-to-face adjacency', () => {
    const cube = createCubeMesh(1, 1, 1);
    const adj = vertexFaces(cube);
    for (let v = 0; v < 8; v += 1) {
      expect((adj.offsets[v + 1] ?? 0) - (adj.offsets[v] ?? 0)).toBe(3);
    }
  });

  it('walks a quad edge loop around a subdivided cube', () => {
    const cube = createCubeMesh(10, 10, 10, 2);
    const table = buildEdgeTable(cube);
    let start = -1;
    for (let e = 0; e < edgeCountOf(table); e += 1) {
      const a = table.edgeVertices[e * 2] ?? 0;
      const b = table.edgeVertices[e * 2 + 1] ?? 0;
      const z = (i: number): number => cube.positionsMm[i * 3 + 2] ?? 0;
      const x = (i: number): number => cube.positionsMm[i * 3] ?? 0;
      if (Math.abs(z(a)) < 1e-6 && Math.abs(z(b)) < 1e-6 && Math.abs(x(a) - x(b)) > 1) {
        start = e;
        break;
      }
    }
    expect(start).toBeGreaterThanOrEqual(0);
    const loop = edgeLoop(table, start);
    expect(loop.length).toBe(8);
    expect(new Set(loop).size).toBe(8);
  });

  it('welds duplicated vertices and keeps a consistent remap', () => {
    const soup = createPolygonMesh(
      Float32Array.from([
        0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0.0000001, 1, 1, 0, 2, 0, 0, 2, 1, 0,
      ]),
      Uint32Array.from([0, 4, 8]),
      Uint32Array.from([0, 1, 2, 3, 4, 6, 7, 5]),
    );
    const welded = weldVertices(soup, 0.001);
    expect(vertexCountOf(welded.mesh)).toBe(6);
    expect(faceCountOf(welded.mesh)).toBe(2);
    expect(welded.remap.vertexMap[4]).toBe(welded.remap.vertexMap[1]);
    expect(welded.remap.faceMap[1]).toBe(1);
    expect(meshDiagnostics(welded.mesh).boundaryEdgeCount).toBe(6);
  });
});
