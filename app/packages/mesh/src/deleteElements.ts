import { faceCorners, faceCountOf, vertexCountOf } from './polygonMesh';
import { compactMeshWithFaces, uniqueValidIndices } from './meshEditUtils';
import { identityRemap } from './remap';
import { buildEdgeTable, edgeCountOf, facesOfEdge } from './topology';
import type { MeshEditResult, MeshElementKind, PolygonMesh } from './types';

function collectFacesToRemove(
  mesh: PolygonMesh,
  kind: MeshElementKind,
  indices: readonly number[],
): ReadonlySet<number> {
  const fCount = faceCountOf(mesh);
  const vCount = vertexCountOf(mesh);
  if (kind === 'face') {
    return new Set(uniqueValidIndices(indices, fCount));
  }
  if (kind === 'edge') {
    const table = buildEdgeTable(mesh);
    const picked = uniqueValidIndices(indices, edgeCountOf(table));
    const drop = new Set<number>();
    for (const e of picked) {
      for (const f of facesOfEdge(table, e)) drop.add(f);
    }
    return drop;
  }
  const pickedVerts = new Set(uniqueValidIndices(indices, vCount));
  const drop = new Set<number>();
  if (pickedVerts.size === 0) return drop;
  for (let f = 0; f < fCount; f += 1) {
    for (const v of faceCorners(mesh, f)) {
      if (pickedVerts.has(v)) {
        drop.add(f);
        break;
      }
    }
  }
  return drop;
}

/**
 * Deletes selected faces, edges (dissolving adjacent faces), or vertices (removing incident faces)
 * and compacts orphaned vertices, returning a clean `MeshRemap`.
 */
export function deleteMeshElements(
  mesh: PolygonMesh,
  kind: MeshElementKind,
  indices: readonly number[],
): MeshEditResult {
  const fCount = faceCountOf(mesh);
  const vCount = vertexCountOf(mesh);
  const drop = collectFacesToRemove(mesh, kind, indices);
  if (drop.size === 0) {
    const table = buildEdgeTable(mesh);
    return { mesh, remap: identityRemap(vCount, edgeCountOf(table), fCount) };
  }
  const candidates: { readonly oldFaceIndex: number; readonly corners: readonly number[] }[] = [];
  for (let f = 0; f < fCount; f += 1) {
    if (drop.has(f)) continue;
    candidates.push({ oldFaceIndex: f, corners: Array.from(faceCorners(mesh, f)) });
  }
  return compactMeshWithFaces(mesh, Array.from(mesh.positionsMm), vCount, candidates);
}
