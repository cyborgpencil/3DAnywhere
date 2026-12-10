import { createPolygonMesh, faceCorners, faceCountOf, vertexCountOf } from './polygonMesh';
import { buildEdgeTable, edgeCountOf } from './topology';
import type { MeshRemap, PolygonMesh } from './types';

/** Builds an edge remap from `before` to `after` given `vertexMap`. */
export function buildEdgeRemap(
  before: PolygonMesh,
  after: PolygonMesh,
  vertexMap: Int32Array,
): Int32Array {
  const oldTable = buildEdgeTable(before);
  const newTable = buildEdgeTable(after);
  const stride = vertexCountOf(after);
  const lookup = new Map<number, number>();
  for (let e = 0; e < edgeCountOf(newTable); e += 1) {
    const a = newTable.edgeVertices[e * 2] ?? 0;
    const b = newTable.edgeVertices[e * 2 + 1] ?? 0;
    lookup.set(a * stride + b, e);
  }
  const edgeMap = new Int32Array(edgeCountOf(oldTable)).fill(-1);
  for (let e = 0; e < edgeMap.length; e += 1) {
    const a = vertexMap[oldTable.edgeVertices[e * 2] ?? 0] ?? -1;
    const b = vertexMap[oldTable.edgeVertices[e * 2 + 1] ?? 0] ?? -1;
    if (a >= 0 && b >= 0 && a !== b) {
      edgeMap[e] = lookup.get(Math.min(a, b) * stride + Math.max(a, b)) ?? -1;
    }
  }
  return edgeMap;
}

/**
 * Rebuilds a mesh from candidate faces (keeping valid non-degenerate faces and compacting
 * unreferenced vertices), returning both the compacted mesh and element remaps.
 */
export function compactMeshWithFaces(
  source: PolygonMesh,
  positions: readonly number[],
  sourceVertexCount: number,
  candidateFaces: readonly { readonly oldFaceIndex: number; readonly corners: readonly number[] }[],
): { readonly mesh: PolygonMesh; readonly remap: MeshRemap } {
  const used = new Uint8Array(Math.floor(positions.length / 3));
  const keptFaces: { readonly oldFaceIndex: number; readonly corners: readonly number[] }[] = [];
  for (const item of candidateFaces) {
    const ring: number[] = [];
    for (const v of item.corners) {
      if (ring[ring.length - 1] !== v) ring.push(v);
    }
    if (ring.length > 1 && ring[0] === ring[ring.length - 1]) ring.pop();
    if (ring.length < 3 || new Set(ring).size !== ring.length) continue;
    for (const v of ring) used[v] = 1;
    keptFaces.push({ oldFaceIndex: item.oldFaceIndex, corners: ring });
  }
  const fullVertexMap = new Int32Array(used.length).fill(-1);
  const nextPositions: number[] = [];
  for (let v = 0; v < used.length; v += 1) {
    if (used[v] !== 1) continue;
    fullVertexMap[v] = nextPositions.length / 3;
    nextPositions.push(positions[v * 3] ?? 0, positions[v * 3 + 1] ?? 0, positions[v * 3 + 2] ?? 0);
  }
  const offsets: number[] = [0];
  const indices: number[] = [];
  const faceMap = new Int32Array(faceCountOf(source)).fill(-1);
  for (let i = 0; i < keptFaces.length; i += 1) {
    const f = keptFaces[i];
    if (!f) continue;
    for (const c of f.corners) indices.push(fullVertexMap[c] ?? 0);
    offsets.push(indices.length);
    if (f.oldFaceIndex >= 0 && f.oldFaceIndex < faceMap.length) {
      faceMap[f.oldFaceIndex] = i;
    }
  }
  const mesh = createPolygonMesh(
    Float32Array.from(nextPositions),
    Uint32Array.from(offsets),
    Uint32Array.from(indices),
  );
  const vertexMap = fullVertexMap.slice(0, sourceVertexCount);
  return {
    mesh,
    remap: { vertexMap, edgeMap: buildEdgeRemap(source, mesh, vertexMap), faceMap },
  };
}

/** Filters valid unique indices in `[0, limit)`. */
export function uniqueValidIndices(indices: readonly number[], limit: number): number[] {
  const seen = new Set<number>();
  for (const idx of indices) {
    if (Number.isInteger(idx) && idx >= 0 && idx < limit) seen.add(idx);
  }
  return [...seen].sort((a, b) => a - b);
}

/** Collects raw corner arrays for all faces of `mesh`. */
export function extractFaceCornerLists(mesh: PolygonMesh): number[][] {
  const faces: number[][] = [];
  for (let f = 0; f < faceCountOf(mesh); f += 1) {
    faces.push(Array.from(faceCorners(mesh, f)));
  }
  return faces;
}
