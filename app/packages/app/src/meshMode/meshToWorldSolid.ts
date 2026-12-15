import type { BodyStyle, NodeId, ProjectDocument } from '@3da/core';
import {
  buildEdgeTable,
  edgeCountOf,
  faceCorners,
  faceCountOf,
  triangulate,
  type PolygonMesh,
} from '@3da/mesh';
import type {
  WorldMeshEdgeGroup,
  WorldMeshFaceGroup,
  WorldSolidMesh,
  WorldSolidMeshData,
} from '@3da/render';

const dataCache = new WeakMap<PolygonMesh, WorldSolidMeshData>();

function buildFaceGroups(triToFace: Uint32Array, faceCount: number): WorldMeshFaceGroup[] {
  const groups: WorldMeshFaceGroup[] = [];
  if (triToFace.length === 0 || faceCount === 0) return groups;
  let curFace = triToFace[0] ?? 0;
  let start = 0;
  for (let t = 1; t < triToFace.length; t += 1) {
    const f = triToFace[t] ?? 0;
    if (f !== curFace) {
      groups.push({ faceId: curFace, start, count: t - start });
      curFace = f;
      start = t;
    }
  }
  groups.push({ faceId: curFace, start, count: triToFace.length - start });
  return groups;
}

function buildEdgeSegments(mesh: PolygonMesh): {
  readonly edgePositionsMm: Float32Array;
  readonly edgeGroups: WorldMeshEdgeGroup[];
} {
  const table = buildEdgeTable(mesh);
  const count = edgeCountOf(table);
  const edgePositionsMm = new Float32Array(count * 6);
  const edgeGroups: WorldMeshEdgeGroup[] = [];
  for (let e = 0; e < count; e += 1) {
    const a = (table.edgeVertices[e * 2] ?? 0) * 3;
    const b = (table.edgeVertices[e * 2 + 1] ?? 0) * 3;
    const dst = e * 6;
    edgePositionsMm[dst] = mesh.positionsMm[a] ?? 0;
    edgePositionsMm[dst + 1] = mesh.positionsMm[a + 1] ?? 0;
    edgePositionsMm[dst + 2] = mesh.positionsMm[a + 2] ?? 0;
    edgePositionsMm[dst + 3] = mesh.positionsMm[b] ?? 0;
    edgePositionsMm[dst + 4] = mesh.positionsMm[b + 1] ?? 0;
    edgePositionsMm[dst + 5] = mesh.positionsMm[b + 2] ?? 0;
    edgeGroups.push({ edgeId: e, start: e * 2, count: 2 });
  }
  return { edgePositionsMm, edgeGroups };
}

function buildFaceCenters(mesh: PolygonMesh): Float32Array {
  const count = faceCountOf(mesh);
  const out = new Float32Array(count * 3);
  for (let f = 0; f < count; f += 1) {
    const corners = faceCorners(mesh, f);
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (const v of corners) {
      sx += mesh.positionsMm[v * 3] ?? 0;
      sy += mesh.positionsMm[v * 3 + 1] ?? 0;
      sz += mesh.positionsMm[v * 3 + 2] ?? 0;
    }
    const n = Math.max(1, corners.length);
    out[f * 3] = sx / n;
    out[f * 3 + 1] = sy / n;
    out[f * 3 + 2] = sz / n;
  }
  return out;
}

/** Converts a `PolygonMesh` into retained `WorldSolidMeshData`, cached per immutable mesh instance. */
export function polygonMeshToWorldData(
  mesh: PolygonMesh,
  meshVersion?: string,
): WorldSolidMeshData {
  let cached = dataCache.get(mesh);
  if (!cached) {
    const tri = triangulate(mesh);
    const faceCount = faceCountOf(mesh);
    const highFacet = faceCount > 25_000;
    const faceGroups = highFacet ? [] : buildFaceGroups(tri.triToFace, faceCount);
    const edgeData = highFacet
      ? { edgePositionsMm: new Float32Array(0), edgeGroups: [] as WorldMeshEdgeGroup[] }
      : buildEdgeSegments(mesh);
    const faceCentersMm = highFacet ? undefined : buildFaceCenters(mesh);
    cached = {
      ...(meshVersion ? { meshVersion } : {}),
      positionsMm: mesh.positionsMm,
      normals: new Float32Array(0),
      indices: tri.indices,
      triangleCount: tri.indices.length / 3,
      faceGroups,
      edgePositionsMm: edgeData.edgePositionsMm,
      edgeGroups: edgeData.edgeGroups,
      ...(faceCentersMm !== undefined ? { faceCentersMm } : {}),
    };
    dataCache.set(mesh, cached);
  }
  if (meshVersion && cached.meshVersion !== meshVersion) {
    return { ...cached, meshVersion };
  }
  return cached;
}

export function meshHandleId(bodyId: NodeId): string {
  return `mesh:${bodyId}`;
}

export function parseMeshBodyId(handleId: string): NodeId | null {
  return handleId.startsWith('mesh:') ? handleId.slice(5) : null;
}

export function meshBodyToWorldSolid(
  bodyId: NodeId,
  mesh: PolygonMesh,
  version: number,
  style?: BodyStyle,
  preview = false,
): WorldSolidMesh {
  return {
    handleId: meshHandleId(bodyId),
    featureId: null,
    bodyId,
    mesh: polygonMeshToWorldData(mesh, `${bodyId}:${String(version)}`),
    preview,
    ...(style ? { style } : {}),
  };
}

export function readBodyStyle(doc: ProjectDocument, bodyId: NodeId): BodyStyle | undefined {
  return doc.bodyStyles?.[bodyId];
}
