import { createPolygonMesh, faceCorners, faceCountOf, vertexCountOf } from './polygonMesh';
import type { MeshEditResult, PolygonMesh } from './types';
import { buildEdgeTable, edgeCountOf } from './topology';

function mapEdges(before: PolygonMesh, after: PolygonMesh, vertexMap: Int32Array): Int32Array {
  const oldTable = buildEdgeTable(before);
  const newTable = buildEdgeTable(after);
  const stride = vertexCountOf(after);
  const lookup = new Map<number, number>();
  for (let e = 0; e < edgeCountOf(newTable); e += 1) {
    lookup.set(
      (newTable.edgeVertices[e * 2] ?? 0) * stride + (newTable.edgeVertices[e * 2 + 1] ?? 0),
      e,
    );
  }
  const edgeMap = new Int32Array(edgeCountOf(oldTable)).fill(-1);
  for (let e = 0; e < edgeMap.length; e += 1) {
    const a = vertexMap[oldTable.edgeVertices[e * 2] ?? 0] ?? 0;
    const b = vertexMap[oldTable.edgeVertices[e * 2 + 1] ?? 0] ?? 0;
    if (a !== b) edgeMap[e] = lookup.get(Math.min(a, b) * stride + Math.max(a, b)) ?? -1;
  }
  return edgeMap;
}

/** Welds vertices closer than `toleranceMm` (grid snapping) and drops faces that collapse. */
export function weldVertices(mesh: PolygonMesh, toleranceMm: number): MeshEditResult {
  const tol = Math.max(toleranceMm, 1e-6);
  const count = vertexCountOf(mesh);
  const cells = new Map<string, number>();
  const vertexMap = new Int32Array(count);
  const kept: number[] = [];
  for (let v = 0; v < count; v += 1) {
    const x = mesh.positionsMm[v * 3] ?? 0;
    const y = mesh.positionsMm[v * 3 + 1] ?? 0;
    const z = mesh.positionsMm[v * 3 + 2] ?? 0;
    const cell = `${String(Math.round(x / tol))},${String(Math.round(y / tol))},${String(Math.round(z / tol))}`;
    let target = cells.get(cell);
    if (target === undefined) {
      target = kept.length / 3;
      cells.set(cell, target);
      kept.push(x, y, z);
    }
    vertexMap[v] = target;
  }
  const offsets: number[] = [0];
  const indices: number[] = [];
  const faceMap = new Int32Array(faceCountOf(mesh)).fill(-1);
  let faces = 0;
  for (let f = 0; f < faceCountOf(mesh); f += 1) {
    const ring: number[] = [];
    for (const v of faceCorners(mesh, f)) {
      const mapped = vertexMap[v] ?? 0;
      if (ring[ring.length - 1] !== mapped) ring.push(mapped);
    }
    if (ring.length > 1 && ring[0] === ring[ring.length - 1]) ring.pop();
    if (ring.length < 3 || new Set(ring).size !== ring.length) continue;
    indices.push(...ring);
    offsets.push(indices.length);
    faceMap[f] = faces;
    faces += 1;
  }
  const next = createPolygonMesh(
    Float32Array.from(kept),
    Uint32Array.from(offsets),
    Uint32Array.from(indices),
  );
  return { mesh: next, remap: { vertexMap, edgeMap: mapEdges(mesh, next, vertexMap), faceMap } };
}
