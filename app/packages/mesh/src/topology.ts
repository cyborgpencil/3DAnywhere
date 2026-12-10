import { faceCountOf, faceCorners, vertexCountOf } from './polygonMesh';
import type { PolygonMesh } from './types';

/** Unique undirected edges of a mesh and which faces use them. Built on demand, never persisted. */
export type EdgeTable = {
  /** `2 * edgeCount` vertex indices, each pair stored low to high. */
  readonly edgeVertices: Uint32Array;
  /** For every face corner `i`, the edge from corner `i` to the next corner of the same face. */
  readonly cornerEdge: Uint32Array;
  /** `edgeCount + 1` prefix sums into `edgeFaces`. */
  readonly edgeFaceOffsets: Uint32Array;
  readonly edgeFaces: Uint32Array;
};

export function edgeCountOf(table: EdgeTable): number {
  return table.edgeVertices.length / 2;
}

/** Faces that use `edge`. */
export function facesOfEdge(table: EdgeTable, edge: number): Uint32Array {
  return table.edgeFaces.subarray(
    table.edgeFaceOffsets[edge] ?? 0,
    table.edgeFaceOffsets[edge + 1] ?? 0,
  );
}

/** Builds the edge table; edge indices follow first appearance in face order. */
export function buildEdgeTable(mesh: PolygonMesh): EdgeTable {
  const vertexCount = vertexCountOf(mesh);
  const lookup = new Map<number, number>();
  const verts: number[] = [];
  const cornerEdge = new Uint32Array(mesh.faceIndices.length);
  const uses: number[] = [];
  const faceOfCorner = new Uint32Array(mesh.faceIndices.length);
  for (let f = 0; f < faceCountOf(mesh); f += 1) {
    const start = mesh.faceOffsets[f] ?? 0;
    const corners = faceCorners(mesh, f);
    for (let i = 0; i < corners.length; i += 1) {
      const a = corners[i] ?? 0;
      const b = corners[(i + 1) % corners.length] ?? 0;
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const key = lo * vertexCount + hi;
      let edge = lookup.get(key);
      if (edge === undefined) {
        edge = verts.length / 2;
        lookup.set(key, edge);
        verts.push(lo, hi);
        uses.push(0);
      }
      uses[edge] = (uses[edge] ?? 0) + 1;
      cornerEdge[start + i] = edge;
      faceOfCorner[start + i] = f;
    }
  }
  const offsets = new Uint32Array(uses.length + 1);
  for (let e = 0; e < uses.length; e += 1) offsets[e + 1] = (offsets[e] ?? 0) + (uses[e] ?? 0);
  const fill = new Uint32Array(uses.length);
  const edgeFaces = new Uint32Array(cornerEdge.length);
  for (let c = 0; c < cornerEdge.length; c += 1) {
    const e = cornerEdge[c] ?? 0;
    edgeFaces[(offsets[e] ?? 0) + (fill[e] ?? 0)] = faceOfCorner[c] ?? 0;
    fill[e] = (fill[e] ?? 0) + 1;
  }
  return { edgeVertices: Uint32Array.from(verts), cornerEdge, edgeFaceOffsets: offsets, edgeFaces };
}

/** Edges used by exactly one face (the open boundary of the mesh). */
export function boundaryEdges(table: EdgeTable): number[] {
  const out: number[] = [];
  for (let e = 0; e < edgeCountOf(table); e += 1) {
    if (facesOfEdge(table, e).length === 1) out.push(e);
  }
  return out;
}

export type MeshDiagnostics = {
  readonly vertexCount: number;
  readonly faceCount: number;
  readonly edgeCount: number;
  readonly triangleCount: number;
  readonly boundaryEdgeCount: number;
  readonly nonManifoldEdgeCount: number;
  readonly inconsistentEdgeCount: number;
  readonly degenerateFaceCount: number;
  /** Closed, every edge shared by exactly two consistently wound faces, no degenerate faces. */
  readonly watertight: boolean;
};

function countInconsistentEdges(mesh: PolygonMesh, table: EdgeTable): number {
  const forward = new Int8Array(edgeCountOf(table));
  let bad = 0;
  for (let f = 0; f < faceCountOf(mesh); f += 1) {
    const start = mesh.faceOffsets[f] ?? 0;
    const corners = faceCorners(mesh, f);
    for (let i = 0; i < corners.length; i += 1) {
      const e = table.cornerEdge[start + i] ?? 0;
      if (facesOfEdge(table, e).length !== 2) continue;
      const a = corners[i] ?? 0;
      const dir = a === (table.edgeVertices[e * 2] ?? 0) ? 1 : -1;
      const seen = forward[e] ?? 0;
      if (seen === 0) forward[e] = dir;
      else if (seen === dir) bad += 1;
    }
  }
  return bad;
}

function countDegenerateFaces(mesh: PolygonMesh): number {
  let count = 0;
  for (let f = 0; f < faceCountOf(mesh); f += 1) {
    const corners = faceCorners(mesh, f);
    if (new Set(corners).size !== corners.length) count += 1;
  }
  return count;
}

/** Watertight and manifold diagnostics used before Boolean and for status readouts. */
export function meshDiagnostics(mesh: PolygonMesh, table = buildEdgeTable(mesh)): MeshDiagnostics {
  let boundary = 0;
  let nonManifold = 0;
  for (let e = 0; e < edgeCountOf(table); e += 1) {
    const uses = facesOfEdge(table, e).length;
    if (uses === 1) boundary += 1;
    else if (uses > 2) nonManifold += 1;
  }
  const inconsistent = countInconsistentEdges(mesh, table);
  const degenerate = countDegenerateFaces(mesh);
  return {
    vertexCount: vertexCountOf(mesh),
    faceCount: faceCountOf(mesh),
    edgeCount: edgeCountOf(table),
    triangleCount: Math.max(0, mesh.faceIndices.length - 2 * faceCountOf(mesh)),
    boundaryEdgeCount: boundary,
    nonManifoldEdgeCount: nonManifold,
    inconsistentEdgeCount: inconsistent,
    degenerateFaceCount: degenerate,
    watertight: boundary === 0 && nonManifold === 0 && inconsistent === 0 && degenerate === 0,
  };
}

/** For each vertex, the faces that use it (CSR layout). */
export function vertexFaces(mesh: PolygonMesh): {
  readonly offsets: Uint32Array;
  readonly faces: Uint32Array;
} {
  const count = vertexCountOf(mesh);
  const offsets = new Uint32Array(count + 1);
  for (const v of mesh.faceIndices) offsets[v + 1] = (offsets[v + 1] ?? 0) + 1;
  for (let v = 0; v < count; v += 1) offsets[v + 1] = (offsets[v + 1] ?? 0) + (offsets[v] ?? 0);
  const fill = new Uint32Array(count);
  const faces = new Uint32Array(mesh.faceIndices.length);
  for (let f = 0; f < faceCountOf(mesh); f += 1) {
    for (const v of faceCorners(mesh, f)) {
      faces[(offsets[v] ?? 0) + (fill[v] ?? 0)] = f;
      fill[v] = (fill[v] ?? 0) + 1;
    }
  }
  return { offsets, faces };
}

function edgesAtVertex(table: EdgeTable, vertex: number): number[] {
  const out: number[] = [];
  for (let e = 0; e < edgeCountOf(table); e += 1) {
    if (table.edgeVertices[e * 2] === vertex || table.edgeVertices[e * 2 + 1] === vertex)
      out.push(e);
  }
  return out;
}

function stepLoop(table: EdgeTable, edge: number, vertex: number): number | null {
  const at = edgesAtVertex(table, vertex);
  if (at.length !== 4) return null;
  const used = new Set(facesOfEdge(table, edge));
  const opposite = at.filter((e) => e !== edge && facesOfEdge(table, e).every((f) => !used.has(f)));
  return opposite.length === 1 ? (opposite[0] ?? null) : null;
}

/** Walks the quad edge loop through `edge` in both directions (stops at poles and boundaries). */
export function edgeLoop(table: EdgeTable, edge: number): number[] {
  const loop = [edge];
  const seen = new Set(loop);
  for (const startEnd of [1, 0]) {
    let current = edge;
    let vertex = table.edgeVertices[edge * 2 + startEnd] ?? 0;
    for (;;) {
      const next = stepLoop(table, current, vertex);
      if (next === null || seen.has(next)) break;
      seen.add(next);
      if (startEnd === 1) loop.push(next);
      else loop.unshift(next);
      const a = table.edgeVertices[next * 2] ?? 0;
      const b = table.edgeVertices[next * 2 + 1] ?? 0;
      vertex = a === vertex ? b : a;
      current = next;
    }
  }
  return loop;
}
