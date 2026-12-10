import { faceCorners, faceCountOf, vertexCountOf } from './polygonMesh';
import { buildEdgeRemap, compactMeshWithFaces, uniqueValidIndices } from './meshEditUtils';
import { identityRemap } from './remap';
import { buildEdgeTable, edgeCountOf } from './topology';
import type { MeshEditResult, PolygonMesh } from './types';

function rewriteFacesWithVertexMerge(
  mesh: PolygonMesh,
  positions: number[],
  remapV: Int32Array,
): MeshEditResult {
  const vCount = vertexCountOf(mesh);
  const candidates: { readonly oldFaceIndex: number; readonly corners: readonly number[] }[] = [];
  for (let f = 0; f < faceCountOf(mesh); f += 1) {
    const corners = Array.from(faceCorners(mesh, f), (v) => remapV[v] ?? v);
    candidates.push({ oldFaceIndex: f, corners });
  }
  const compacted = compactMeshWithFaces(mesh, positions, vCount, candidates);
  const vertexMap = Int32Array.from(
    { length: vCount },
    (_, v) => compacted.remap.vertexMap[remapV[v] ?? v] ?? -1,
  );
  return {
    mesh: compacted.mesh,
    remap: {
      vertexMap,
      edgeMap: buildEdgeRemap(mesh, compacted.mesh, vertexMap),
      faceMap: compacted.remap.faceMap,
    },
  };
}

/**
 * Collapses all selected vertices into one vertex at their centroid, dropping degenerate faces
 * and compacting unused vertices.
 */
export function mergeVerticesAtCenter(
  mesh: PolygonMesh,
  vertexIndices: readonly number[],
): MeshEditResult {
  const vCount = vertexCountOf(mesh);
  const picked = uniqueValidIndices(vertexIndices, vCount);
  if (picked.length < 2) {
    const table = buildEdgeTable(mesh);
    return { mesh, remap: identityRemap(vCount, edgeCountOf(table), faceCountOf(mesh)) };
  }
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const v of picked) {
    sx += mesh.positionsMm[v * 3] ?? 0;
    sy += mesh.positionsMm[v * 3 + 1] ?? 0;
    sz += mesh.positionsMm[v * 3 + 2] ?? 0;
  }
  const positions = Array.from(mesh.positionsMm);
  const keep = picked[0] ?? 0;
  positions[keep * 3] = sx / picked.length;
  positions[keep * 3 + 1] = sy / picked.length;
  positions[keep * 3 + 2] = sz / picked.length;
  const pickedSet = new Set(picked);
  const remapV = Int32Array.from({ length: vCount }, (_, i) => (pickedSet.has(i) ? keep : i));
  return rewriteFacesWithVertexMerge(mesh, positions, remapV);
}

export type MergeByDistanceResult = MeshEditResult & {
  readonly removedCount: number;
};

/**
 * Welds vertices within `thresholdMm` (either restricted to `vertexIndices` or across the whole
 * mesh when omitted/empty) and returns the number of removed vertices.
 */
export function mergeVerticesByDistance(
  mesh: PolygonMesh,
  thresholdMm: number,
  vertexIndices?: readonly number[],
): MergeByDistanceResult {
  const vCount = vertexCountOf(mesh);
  const tol = Math.max(0, thresholdMm);
  const picked = vertexIndices ? uniqueValidIndices(vertexIndices, vCount) : [];
  const targets = picked.length > 0 ? picked : Array.from({ length: vCount }, (_, i) => i);
  if (targets.length < 2 || tol <= 0) {
    const table = buildEdgeTable(mesh);
    return {
      mesh,
      remap: identityRemap(vCount, edgeCountOf(table), faceCountOf(mesh)),
      removedCount: 0,
    };
  }
  const remapV = Int32Array.from({ length: vCount }, (_, i) => i);
  const tolSq = tol * tol;
  const reps: number[] = [];
  let merged = 0;
  for (const v of targets) {
    const vx = mesh.positionsMm[v * 3] ?? 0;
    const vy = mesh.positionsMm[v * 3 + 1] ?? 0;
    const vz = mesh.positionsMm[v * 3 + 2] ?? 0;
    let found = -1;
    for (const r of reps) {
      const dx = vx - (mesh.positionsMm[r * 3] ?? 0);
      const dy = vy - (mesh.positionsMm[r * 3 + 1] ?? 0);
      const dz = vz - (mesh.positionsMm[r * 3 + 2] ?? 0);
      if (dx * dx + dy * dy + dz * dz <= tolSq) {
        found = r;
        break;
      }
    }
    if (found >= 0) {
      remapV[v] = found;
      merged += 1;
    } else {
      reps.push(v);
    }
  }
  if (merged === 0) {
    const table = buildEdgeTable(mesh);
    return {
      mesh,
      remap: identityRemap(vCount, edgeCountOf(table), faceCountOf(mesh)),
      removedCount: 0,
    };
  }
  const result = rewriteFacesWithVertexMerge(mesh, Array.from(mesh.positionsMm), remapV);
  return { ...result, removedCount: Math.max(0, vCount - vertexCountOf(result.mesh)) };
}
