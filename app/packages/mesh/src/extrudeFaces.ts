import {
  createPolygonMesh,
  faceCorners,
  faceCountOf,
  faceNormal,
  vertexCountOf,
} from './polygonMesh';
import { buildEdgeRemap, uniqueValidIndices } from './meshEditUtils';
import { identityRemap } from './remap';
import { buildEdgeTable, edgeCountOf } from './topology';
import type { MeshEditResult, PolygonMesh } from './types';

export type ExtrudeDirection =
  'normal' | 'x' | 'y' | 'z' | { readonly x: number; readonly y: number; readonly z: number };

export type ExtrudeFacesOptions = {
  readonly distanceMm: number;
  readonly direction?: ExtrudeDirection | undefined;
  readonly mode?: 'region' | 'each' | undefined;
};

function normalizeDir(dx: number, dy: number, dz: number): readonly [number, number, number] {
  const len = Math.hypot(dx, dy, dz);
  return len < 1e-12 ? [0, 0, 1] : [dx / len, dy / len, dz / len];
}

function resolveAxisDirection(
  direction: ExtrudeDirection | undefined,
  mesh: PolygonMesh,
  faces: readonly number[],
): readonly [number, number, number] {
  if (direction === 'x') return [1, 0, 0];
  if (direction === 'y') return [0, 1, 0];
  if (direction === 'z') return [0, 0, 1];
  if (typeof direction === 'object') return normalizeDir(direction.x, direction.y, direction.z);
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (const f of faces) {
    const n = faceNormal(mesh, f);
    nx += n[0];
    ny += n[1];
    nz += n[2];
  }
  return normalizeDir(nx, ny, nz);
}

type DirectedEdge = { readonly a: number; readonly b: number };

function regionBoundaryEdges(mesh: PolygonMesh, selectedSet: ReadonlySet<number>): DirectedEdge[] {
  const counts = new Map<string, { edge: DirectedEdge; uses: number }>();
  for (const f of selectedSet) {
    const corners = faceCorners(mesh, f);
    for (let i = 0; i < corners.length; i += 1) {
      const a = corners[i] ?? 0;
      const b = corners[(i + 1) % corners.length] ?? 0;
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const key = `${String(lo)}_${String(hi)}`;
      const entry = counts.get(key);
      if (entry) entry.uses += 1;
      else counts.set(key, { edge: { a, b }, uses: 1 });
    }
  }
  const boundary: DirectedEdge[] = [];
  for (const entry of counts.values()) {
    if (entry.uses === 1) boundary.push(entry.edge);
  }
  return boundary;
}

function extrudeRegion(
  mesh: PolygonMesh,
  selected: readonly number[],
  distanceMm: number,
  direction: ExtrudeDirection | undefined,
): MeshEditResult {
  const selectedSet = new Set(selected);
  const [dx, dy, dz] = resolveAxisDirection(direction, mesh, selected);
  const positions = Array.from(mesh.positionsMm);
  const vCount = vertexCountOf(mesh);
  const capVertexMap = new Map<number, number>();
  const ensureCapVertex = (v: number): number => {
    let next = capVertexMap.get(v);
    if (next !== undefined) return next;
    next = positions.length / 3;
    capVertexMap.set(v, next);
    positions.push(
      (mesh.positionsMm[v * 3] ?? 0) + dx * distanceMm,
      (mesh.positionsMm[v * 3 + 1] ?? 0) + dy * distanceMm,
      (mesh.positionsMm[v * 3 + 2] ?? 0) + dz * distanceMm,
    );
    return next;
  };
  const offsets: number[] = [0];
  const indices: number[] = [];
  const fCount = faceCountOf(mesh);
  const faceMap = new Int32Array(fCount);
  let outFace = 0;
  for (let f = 0; f < fCount; f += 1) {
    const corners = Array.from(faceCorners(mesh, f));
    if (selectedSet.has(f)) {
      const capCorners = corners.map(ensureCapVertex);
      indices.push(...(distanceMm < 0 ? capCorners.reverse() : capCorners));
    } else {
      indices.push(...corners);
    }
    offsets.push(indices.length);
    faceMap[f] = outFace;
    outFace += 1;
  }
  for (const { a, b } of regionBoundaryEdges(mesh, selectedSet)) {
    const ca = ensureCapVertex(a);
    const cb = ensureCapVertex(b);
    if (distanceMm >= 0) indices.push(a, b, cb, ca);
    else indices.push(b, a, ca, cb);
    offsets.push(indices.length);
  }
  const next = createPolygonMesh(
    Float32Array.from(positions),
    Uint32Array.from(offsets),
    Uint32Array.from(indices),
  );
  const vertexMap = Int32Array.from({ length: vCount }, (_, i) => i);
  return {
    mesh: next,
    remap: { vertexMap, edgeMap: buildEdgeRemap(mesh, next, vertexMap), faceMap },
  };
}

function extrudeEachFace(
  mesh: PolygonMesh,
  selected: readonly number[],
  distanceMm: number,
  direction: ExtrudeDirection | undefined,
): MeshEditResult {
  const selectedSet = new Set(selected);
  const positions = Array.from(mesh.positionsMm);
  const vCount = vertexCountOf(mesh);
  const offsets: number[] = [0];
  const indices: number[] = [];
  const fCount = faceCountOf(mesh);
  const faceMap = new Int32Array(fCount);
  const sideWalls: number[][] = [];
  for (let f = 0; f < fCount; f += 1) {
    const corners = Array.from(faceCorners(mesh, f));
    if (!selectedSet.has(f)) {
      faceMap[f] = offsets.length - 1;
      indices.push(...corners);
      offsets.push(indices.length);
      continue;
    }
    const [dx, dy, dz] =
      direction === undefined || direction === 'normal'
        ? faceNormal(mesh, f)
        : resolveAxisDirection(direction, mesh, [f]);
    const cap = corners.map((v) => {
      const id = positions.length / 3;
      positions.push(
        (mesh.positionsMm[v * 3] ?? 0) + dx * distanceMm,
        (mesh.positionsMm[v * 3 + 1] ?? 0) + dy * distanceMm,
        (mesh.positionsMm[v * 3 + 2] ?? 0) + dz * distanceMm,
      );
      return id;
    });
    faceMap[f] = offsets.length - 1;
    indices.push(...(distanceMm < 0 ? [...cap].reverse() : cap));
    offsets.push(indices.length);
    for (let i = 0; i < corners.length; i += 1) {
      const a = corners[i] ?? 0;
      const b = corners[(i + 1) % corners.length] ?? 0;
      const ca = cap[i] ?? 0;
      const cb = cap[(i + 1) % cap.length] ?? 0;
      sideWalls.push(distanceMm >= 0 ? [a, b, cb, ca] : [b, a, ca, cb]);
    }
  }
  for (const quad of sideWalls) {
    indices.push(...quad);
    offsets.push(indices.length);
  }
  const next = createPolygonMesh(
    Float32Array.from(positions),
    Uint32Array.from(offsets),
    Uint32Array.from(indices),
  );
  const vertexMap = Int32Array.from({ length: vCount }, (_, i) => i);
  return {
    mesh: next,
    remap: { vertexMap, edgeMap: buildEdgeRemap(mesh, next, vertexMap), faceMap },
  };
}

/**
 * Extrudes selected faces along their normal or a chosen axis, bridging boundary edges with quads.
 * Returns updated `PolygonMesh` and `MeshRemap` (mapping selected faces onto extruded caps).
 */
export function extrudeFaces(
  mesh: PolygonMesh,
  faceIndices: readonly number[],
  options: ExtrudeFacesOptions,
): MeshEditResult {
  const selected = uniqueValidIndices(faceIndices, faceCountOf(mesh));
  if (selected.length === 0) {
    const table = buildEdgeTable(mesh);
    return {
      mesh,
      remap: identityRemap(vertexCountOf(mesh), edgeCountOf(table), faceCountOf(mesh)),
    };
  }
  const mode = options.mode ?? 'region';
  return mode === 'each'
    ? extrudeEachFace(mesh, selected, options.distanceMm, options.direction)
    : extrudeRegion(mesh, selected, options.distanceMm, options.direction);
}
