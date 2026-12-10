import type { NodeId } from '@3da/core';
import {
  buildEdgeTable,
  edgeCountOf,
  edgeLoop,
  faceCorners,
  faceCountOf,
  remapElementRefs,
  vertexCountOf,
  type MeshElementRef,
  type MeshRemap,
  type PolygonMesh,
} from '@3da/mesh';
import type { ModelSelectionRef } from '@3da/render';
import type { ModelSelectMode, SelectionBarMode } from '@3da/ui';
import { applySolidHits } from '../model/modelSelectLayerHelpers';
import { meshHandleId } from './meshToWorldSolid';

export type MeshElementSelection = {
  readonly vertices: readonly number[];
  readonly edges: readonly number[];
  readonly faces: readonly number[];
};

/** Extracts unique vertex, edge, and face indices selected on `bodyId`. */
export function extractSelectedMeshIds(
  selected: readonly ModelSelectionRef[],
  bodyId: NodeId,
): MeshElementSelection {
  const handle = meshHandleId(bodyId);
  const v = new Set<number>();
  const e = new Set<number>();
  const f = new Set<number>();
  for (const ref of selected) {
    if (ref.handleId !== handle) continue;
    if (ref.kind === 'vertex' && ref.vertexId !== undefined) v.add(ref.vertexId);
    else if (ref.kind === 'edge' && ref.edgeId !== undefined) e.add(ref.edgeId);
    else if (ref.kind === 'face' && ref.faceId !== undefined) f.add(ref.faceId);
  }
  return {
    vertices: [...v].sort((a, b) => a - b),
    edges: [...e].sort((a, b) => a - b),
    faces: [...f].sort((a, b) => a - b),
  };
}

/** Expands an Alt+click edge hit to its full quad edge loop via `@3da/mesh`. */
export function expandMeshEdgeLoop(
  mesh: PolygonMesh,
  bodyId: NodeId,
  edgeId: number,
  current: readonly ModelSelectionRef[],
  mode: ModelSelectMode,
): ModelSelectionRef[] {
  const handle = meshHandleId(bodyId);
  const table = buildEdgeTable(mesh);
  const loopRefs: ModelSelectionRef[] = edgeLoop(table, edgeId).map((id) => ({
    kind: 'edge',
    handleId: handle,
    edgeId: id,
  }));
  return applySolidHits(current, loopRefs, mode, false);
}

/** Converts mesh sub-element selection across Vertex / Edge / Face modes (Blender-style). */
export function convertMeshSelectionMode(
  mesh: PolygonMesh,
  bodyId: NodeId,
  current: readonly ModelSelectionRef[],
  nextMode: SelectionBarMode,
): ModelSelectionRef[] {
  const handle = meshHandleId(bodyId);
  if (nextMode === 'body') return [{ kind: 'body', handleId: handle }];
  if (nextMode === 'auto') return [...current];
  const sel = extractSelectedMeshIds(current, bodyId);
  const vSet = new Set(sel.vertices);
  const eSet = new Set(sel.edges);
  const fSet = new Set(sel.faces);
  const table = buildEdgeTable(mesh);
  if (nextMode === 'vertex') {
    const out = new Set<number>(vSet);
    for (const edge of eSet) {
      out.add(table.edgeVertices[edge * 2] ?? 0);
      out.add(table.edgeVertices[edge * 2 + 1] ?? 0);
    }
    for (const face of fSet) {
      for (const v of faceCorners(mesh, face)) out.add(v);
    }
    return [...out].map((vertexId) => ({ kind: 'vertex', handleId: handle, vertexId }));
  }
  if (nextMode === 'edge') {
    const out = new Set<number>(eSet);
    for (let e = 0; e < edgeCountOf(table); e += 1) {
      const a = table.edgeVertices[e * 2] ?? 0;
      const b = table.edgeVertices[e * 2 + 1] ?? 0;
      if (vSet.has(a) && vSet.has(b)) out.add(e);
    }
    for (const face of fSet) {
      const start = mesh.faceOffsets[face] ?? 0;
      const end = mesh.faceOffsets[face + 1] ?? 0;
      for (let c = start; c < end; c += 1) out.add(table.cornerEdge[c] ?? 0);
    }
    return [...out].map((edgeId) => ({ kind: 'edge', handleId: handle, edgeId }));
  }
  const out = new Set<number>(fSet);
  for (let f = 0; f < faceCountOf(mesh); f += 1) {
    const corners = faceCorners(mesh, f);
    if (vSet.size > 0 && corners.every((v) => vSet.has(v))) out.add(f);
    if (eSet.size > 0) {
      const start = mesh.faceOffsets[f] ?? 0;
      const end = mesh.faceOffsets[f + 1] ?? 0;
      let allEdges = true;
      for (let c = start; c < end; c += 1) {
        if (!eSet.has(table.cornerEdge[c] ?? 0)) {
          allEdges = false;
          break;
        }
      }
      if (allEdges) out.add(f);
    }
  }
  return [...out].map((faceId) => ({ kind: 'face', handleId: handle, faceId }));
}

/** Selects all elements of the active selection mode on `bodyId` (`Ctrl+A`). */
export function selectAllMeshElements(
  mesh: PolygonMesh,
  bodyId: NodeId,
  mode: SelectionBarMode,
): ModelSelectionRef[] {
  const handle = meshHandleId(bodyId);
  if (mode === 'body') return [{ kind: 'body', handleId: handle }];
  if (mode === 'vertex') {
    return Array.from({ length: vertexCountOf(mesh) }, (_, vertexId) => ({
      kind: 'vertex',
      handleId: handle,
      vertexId,
    }));
  }
  if (mode === 'edge') {
    const count = edgeCountOf(buildEdgeTable(mesh));
    return Array.from({ length: count }, (_, edgeId) => ({
      kind: 'edge',
      handleId: handle,
      edgeId,
    }));
  }
  return Array.from({ length: faceCountOf(mesh) }, (_, faceId) => ({
    kind: 'face',
    handleId: handle,
    faceId,
  }));
}

/** Applies a `@3da/mesh` `MeshRemap` to `ModelSelectionRef[]` after a topology edit. */
export function remapModelMeshSelection(
  current: readonly ModelSelectionRef[],
  bodyId: NodeId,
  remap: MeshRemap,
  nextVersion: number,
): ModelSelectionRef[] {
  const handle = meshHandleId(bodyId);
  const refs: MeshElementRef[] = [];
  const keptOther: ModelSelectionRef[] = [];
  for (const item of current) {
    if (item.handleId !== handle || item.kind === 'body' || item.kind === 'sketch') {
      keptOther.push(item);
      continue;
    }
    const index =
      item.kind === 'vertex' ? item.vertexId : item.kind === 'edge' ? item.edgeId : item.faceId;
    if (index === undefined) continue;
    refs.push({ bodyId, element: item.kind, index, meshVersion: nextVersion - 1 });
  }
  const remapped = remapElementRefs(refs, remap, nextVersion).map<ModelSelectionRef>((r) =>
    r.element === 'vertex'
      ? { kind: 'vertex', handleId: handle, vertexId: r.index }
      : r.element === 'edge'
        ? { kind: 'edge', handleId: handle, edgeId: r.index }
        : { kind: 'face', handleId: handle, faceId: r.index },
  );
  return [...keptOther, ...remapped];
}
