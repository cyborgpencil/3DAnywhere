import type { Vec3 } from '@3da/core';
import { compactIndexedMesh } from './scanMeshopt';
import { buildPointCloudData } from './scanParsers';
import { findConnectedComponents } from './scanRegionSelect';
import { computeMeshVertexNormals } from './scanStlParser';
import type { ScanPointCloudData } from './scanTypes';

export type ScanHoleLoop = {
  readonly id: number;
  readonly vertexIndices: readonly number[];
  readonly edgeCount: number;
  readonly perimeterMm: number;
  readonly centroidMm: Vec3;
};

export type ScanMeshDiagnostics = {
  readonly holes: readonly ScanHoleLoop[];
  readonly nonManifoldEdges: number;
  readonly flippedEdges: number;
  readonly componentCount: number;
  readonly isWatertight: boolean;
};

export type ScanHoleFillResult = {
  readonly cloud: ScanPointCloudData;
  readonly filledHoleCount: number;
  readonly addedTriangles: number;
  readonly inferredTriangleIndices: readonly number[];
};

export type ScanFixNormalsResult = {
  readonly cloud: ScanPointCloudData;
  readonly flippedCount: number;
};

type DirectedEdgeEntry = {
  readonly a: number;
  readonly b: number;
  readonly uses: { readonly tri: number; readonly forward: boolean }[];
};

function undirKey(a: number, b: number): string {
  return a < b ? `${String(a)}:${String(b)}` : `${String(b)}:${String(a)}`;
}

function buildEdgeTable(indices: Uint32Array): Map<string, DirectedEdgeEntry> {
  const table = new Map<string, DirectedEdgeEntry>();
  const triCount = Math.floor(indices.length / 3);
  for (let t = 0; t < triCount; t += 1) {
    const v0 = indices[t * 3] ?? 0;
    const v1 = indices[t * 3 + 1] ?? 0;
    const v2 = indices[t * 3 + 2] ?? 0;
    for (const [u, v] of [
      [v0, v1],
      [v1, v2],
      [v2, v0],
    ] as const) {
      const k = undirKey(u, v);
      const forward = u < v;
      let entry = table.get(k);
      if (!entry) {
        entry = { a: Math.min(u, v), b: Math.max(u, v), uses: [] };
        table.set(k, entry);
      }
      entry.uses.push({ tri: t, forward });
    }
  }
  return table;
}

function buildLoopMetrics(
  positions: Float32Array,
  verts: readonly number[],
  id: number,
): ScanHoleLoop {
  let sx = 0;
  let sy = 0;
  let sz = 0;
  let perim = 0;
  for (let i = 0; i < verts.length; i += 1) {
    const vi = verts[i] ?? 0;
    const vj = verts[(i + 1) % verts.length] ?? 0;
    const ax = positions[vi * 3] ?? 0;
    const ay = positions[vi * 3 + 1] ?? 0;
    const az = positions[vi * 3 + 2] ?? 0;
    sx += ax;
    sy += ay;
    sz += az;
    perim += Math.hypot(
      (positions[vj * 3] ?? 0) - ax,
      (positions[vj * 3 + 1] ?? 0) - ay,
      (positions[vj * 3 + 2] ?? 0) - az,
    );
  }
  return {
    id,
    vertexIndices: verts,
    edgeCount: verts.length,
    perimeterMm: perim,
    centroidMm: { x: sx / verts.length, y: sy / verts.length, z: sz / verts.length },
  };
}

function traceSingleDirectedLoop(
  start: number,
  target: number,
  outAdj: ReadonlyMap<number, readonly number[]>,
  edgeUsed: Set<string>,
  maxSteps: number,
): number[] {
  const verts: number[] = [start, target];
  let cur = target;
  for (let step = 0; step < maxSteps; step += 1) {
    const nextCandidates = outAdj.get(cur) ?? [];
    let next: number | undefined;
    for (const n of nextCandidates) {
      const dk = `${String(cur)}>${String(n)}`;
      if (!edgeUsed.has(dk)) {
        next = n;
        edgeUsed.add(dk);
        break;
      }
    }
    if (next === undefined || next === start) break;
    verts.push(next);
    cur = next;
  }
  return verts;
}

/** Traces boundary edges along their directed winding so cap triangles never invert. */
function traceHoleLoops(
  positions: Float32Array,
  boundaryEdges: readonly (readonly [number, number])[],
): ScanHoleLoop[] {
  const outAdj = new Map<number, number[]>();
  const edgeUsed = new Set<string>();
  for (const [u, v] of boundaryEdges) {
    let list = outAdj.get(u);
    if (!list) {
      list = [];
      outAdj.set(u, list);
    }
    list.push(v);
  }
  const loops: ScanHoleLoop[] = [];
  for (const [start, target] of boundaryEdges) {
    const startKey = `${String(start)}>${String(target)}`;
    if (edgeUsed.has(startKey)) continue;
    edgeUsed.add(startKey);
    const verts = traceSingleDirectedLoop(
      start,
      target,
      outAdj,
      edgeUsed,
      boundaryEdges.length + 2,
    );
    loops.push(buildLoopMetrics(positions, verts, loops.length));
  }
  return loops.sort((a, b) => a.edgeCount - b.edgeCount).map((h, id) => ({ ...h, id }));
}

/** Analyzes an indexed mesh for open boundary holes, non-manifold edges, flipped edges, and components. */
export function analyzeScanMesh(
  positions: Float32Array,
  indices: Uint32Array,
): ScanMeshDiagnostics {
  const table = buildEdgeTable(indices);
  const boundaryEdges: [number, number][] = [];
  let nonManifoldEdges = 0;
  let flippedEdges = 0;
  for (const entry of table.values()) {
    const count = entry.uses.length;
    if (count === 1) {
      const u = entry.uses[0];
      // Directed opposite to the existing triangle's edge so a cap matches neighbor winding.
      boundaryEdges.push(u?.forward ? [entry.b, entry.a] : [entry.a, entry.b]);
    } else if (count > 2) {
      nonManifoldEdges += 1;
    } else if (count === 2) {
      if (entry.uses[0]?.forward === entry.uses[1]?.forward) flippedEdges += 1;
    }
  }
  const holes = traceHoleLoops(positions, boundaryEdges);
  const componentCount = findConnectedComponents(positions, indices).length;
  return {
    holes,
    nonManifoldEdges,
    flippedEdges,
    componentCount,
    isWatertight:
      holes.length === 0 && nonManifoldEdges === 0 && flippedEdges === 0 && indices.length >= 12,
  };
}

/**
 * Fills either a specific hole (`holeIndex`) or all hole loops with `<= maxHoleEdges` edges
 * (leaving large intentional openings such as hollow tube bores open).
 */
export function fillScanMeshHoles(
  cloud: ScanPointCloudData,
  options: { readonly maxHoleEdges?: number | undefined; readonly holeIndex?: number | undefined },
): ScanHoleFillResult {
  if (!cloud.mesh) {
    return { cloud, filledHoleCount: 0, addedTriangles: 0, inferredTriangleIndices: [] };
  }
  const diag = analyzeScanMesh(cloud.mesh.positions, cloud.mesh.indices);
  const targets = diag.holes.filter((hole) => {
    if (options.holeIndex !== undefined) return hole.id === options.holeIndex;
    const cap = options.maxHoleEdges ?? 8;
    return hole.edgeCount <= cap;
  });
  if (targets.length === 0) {
    return { cloud, filledHoleCount: 0, addedTriangles: 0, inferredTriangleIndices: [] };
  }
  const posList = Array.from(cloud.mesh.positions);
  const idxList = Array.from(cloud.mesh.indices);
  const inferred: number[] = [];
  for (const hole of targets) {
    if (hole.vertexIndices.length < 3) continue;
    const centerIdx = posList.length / 3;
    posList.push(hole.centroidMm.x, hole.centroidMm.y, hole.centroidMm.z);
    for (let i = 0; i < hole.vertexIndices.length; i += 1) {
      const a = hole.vertexIndices[i] ?? 0;
      const b = hole.vertexIndices[(i + 1) % hole.vertexIndices.length] ?? 0;
      inferred.push(Math.floor(idxList.length / 3));
      idxList.push(a, b, centerIdx);
    }
  }
  const nextPos = new Float32Array(posList);
  const nextIdx = new Uint32Array(idxList);
  const nextMesh = {
    positions: nextPos,
    indices: nextIdx,
    normals: computeMeshVertexNormals(nextPos, nextIdx),
  };
  return {
    cloud: buildPointCloudData(nextMesh.positions, nextMesh.normals, undefined, nextMesh),
    filledHoleCount: targets.length,
    addedTriangles: inferred.length,
    inferredTriangleIndices: inferred,
  };
}

function signedVolume(
  positions: Float32Array,
  indices: Uint32Array,
  tris: readonly number[],
): number {
  let vol = 0;
  for (const t of tris) {
    const a = (indices[t * 3] ?? 0) * 3;
    const b = (indices[t * 3 + 1] ?? 0) * 3;
    const c = (indices[t * 3 + 2] ?? 0) * 3;
    const ax = positions[a] ?? 0;
    const ay = positions[a + 1] ?? 0;
    const az = positions[a + 2] ?? 0;
    const bx = positions[b] ?? 0;
    const by = positions[b + 1] ?? 0;
    const bz = positions[b + 2] ?? 0;
    const cx = positions[c] ?? 0;
    const cy = positions[c + 1] ?? 0;
    const cz = positions[c + 2] ?? 0;
    vol += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
  }
  return vol;
}

function buildManifoldTriAdjacency(
  table: ReadonlyMap<string, DirectedEdgeEntry>,
  triCount: number,
): readonly (readonly { readonly neighbor: number; readonly sameDir: boolean }[])[] {
  const adj: { readonly neighbor: number; readonly sameDir: boolean }[][] = Array.from(
    { length: triCount },
    () => [],
  );
  for (const entry of table.values()) {
    if (entry.uses.length !== 2) continue;
    const u0 = entry.uses[0];
    const u1 = entry.uses[1];
    if (!u0 || !u1) continue;
    const sameDir = u0.forward === u1.forward;
    adj[u0.tri]?.push({ neighbor: u1.tri, sameDir });
    adj[u1.tri]?.push({ neighbor: u0.tri, sameDir });
  }
  return adj;
}

function orientComponent(
  positions: Float32Array,
  indices: Uint32Array,
  comp: readonly number[],
  adj: readonly (readonly { readonly neighbor: number; readonly sameDir: boolean }[])[],
  flipFlag: Uint8Array,
): void {
  const isClosed = comp.every((t) => (adj[t]?.length ?? 0) === 3);
  if (!isClosed) return;
  const testIdx = indices.slice();
  for (const t of comp) {
    if (flipFlag[t] === 1) {
      const tmp = testIdx[t * 3 + 1] ?? 0;
      testIdx[t * 3 + 1] = testIdx[t * 3 + 2] ?? 0;
      testIdx[t * 3 + 2] = tmp;
    }
  }
  if (signedVolume(positions, testIdx, comp) < 0) {
    for (const t of comp) flipFlag[t] = flipFlag[t] === 1 ? 0 : 1;
  }
}

/** Propagates consistent triangle winding across manifold edges and ensures outward closed shells. */
export function fixScanMeshNormals(cloud: ScanPointCloudData): ScanFixNormalsResult {
  if (!cloud.mesh) return { cloud, flippedCount: 0 };
  const positions = cloud.mesh.positions;
  const indices = cloud.mesh.indices.slice();
  const triCount = Math.floor(indices.length / 3);
  const adj = buildManifoldTriAdjacency(buildEdgeTable(indices), triCount);
  const visited = new Uint8Array(triCount);
  const flipFlag = new Uint8Array(triCount);
  for (let s = 0; s < triCount; s += 1) {
    if (visited[s] === 1) continue;
    visited[s] = 1;
    const comp: number[] = [s];
    for (let head = 0; head < comp.length; head += 1) {
      const cur = comp[head] ?? 0;
      const curFlip = flipFlag[cur] === 1;
      for (const edge of adj[cur] ?? []) {
        if (visited[edge.neighbor] === 1) continue;
        visited[edge.neighbor] = 1;
        flipFlag[edge.neighbor] = (edge.sameDir ? !curFlip : curFlip) ? 1 : 0;
        comp.push(edge.neighbor);
      }
    }
    orientComponent(positions, indices, comp, adj, flipFlag);
  }
  let flippedCount = 0;
  for (let t = 0; t < triCount; t += 1) {
    if (flipFlag[t] !== 1) continue;
    const tmp = indices[t * 3 + 1] ?? 0;
    indices[t * 3 + 1] = indices[t * 3 + 2] ?? 0;
    indices[t * 3 + 2] = tmp;
    flippedCount += 1;
  }
  const nextMesh = compactIndexedMesh(positions, indices);
  return {
    cloud: buildPointCloudData(nextMesh.positions, nextMesh.normals, undefined, nextMesh),
    flippedCount,
  };
}

function buildSmoothMasksAndAdj(
  indices: Uint32Array,
  vertCount: number,
  selectedTriangles?: readonly number[],
) {
  const table = buildEdgeTable(indices);
  const locked = new Uint8Array(vertCount);
  const vAdj: number[][] = Array.from({ length: vertCount }, () => []);
  for (const entry of table.values()) {
    if (entry.uses.length === 1) {
      locked[entry.a] = 1;
      locked[entry.b] = 1;
    }
    vAdj[entry.a]?.push(entry.b);
    vAdj[entry.b]?.push(entry.a);
  }
  const allowed =
    selectedTriangles && selectedTriangles.length > 0 ? new Uint8Array(vertCount) : null;
  if (allowed && selectedTriangles) {
    for (const t of selectedTriangles) {
      allowed[indices[t * 3] ?? 0] = 1;
      allowed[indices[t * 3 + 1] ?? 0] = 1;
      allowed[indices[t * 3 + 2] ?? 0] = 1;
    }
  }
  return { locked, allowed, vAdj };
}

function applyLaplacianStep(
  pos: Float32Array,
  buf: Float32Array,
  vertCount: number,
  weight: number,
  locked: Uint8Array,
  allowed: Uint8Array | null,
  vAdj: readonly (readonly number[])[],
): void {
  buf.set(pos);
  for (let v = 0; v < vertCount; v += 1) {
    if (locked[v] === 1 || (allowed && allowed[v] === 0)) continue;
    const ns = vAdj[v] ?? [];
    if (ns.length === 0) continue;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (const n of ns) {
      sx += pos[n * 3] ?? 0;
      sy += pos[n * 3 + 1] ?? 0;
      sz += pos[n * 3 + 2] ?? 0;
    }
    const inv = 1 / ns.length;
    const cx = pos[v * 3] ?? 0;
    const cy = pos[v * 3 + 1] ?? 0;
    const cz = pos[v * 3 + 2] ?? 0;
    buf[v * 3] = cx + weight * (sx * inv - cx);
    buf[v * 3 + 1] = cy + weight * (sy * inv - cy);
    buf[v * 3 + 2] = cz + weight * (sz * inv - cz);
  }
  pos.set(buf);
}

/**
 * Non-shrinking Taubin smoothing (`λ = 0.5`, `μ = -0.53`). Locks boundary vertices so open tube
 * rims stay exact, and optionally restricts edits to `selectedTriangles`.
 */
export function taubinSmoothMesh(
  cloud: ScanPointCloudData,
  options: {
    readonly iterations: number;
    readonly lambda?: number | undefined;
    readonly mu?: number | undefined;
    readonly selectedTriangles?: readonly number[] | undefined;
  },
): ScanPointCloudData {
  if (!cloud.mesh || options.iterations <= 0) return cloud;
  const indices = cloud.mesh.indices;
  const vertCount = Math.floor(cloud.mesh.positions.length / 3);
  const pos = cloud.mesh.positions.slice();
  const buf = new Float32Array(pos.length);
  const { locked, allowed, vAdj } = buildSmoothMasksAndAdj(
    indices,
    vertCount,
    options.selectedTriangles,
  );
  const lambda = options.lambda ?? 0.5;
  const mu = options.mu ?? -0.53;
  const iters = Math.min(20, Math.max(1, Math.floor(options.iterations)));
  for (let i = 0; i < iters; i += 1) {
    applyLaplacianStep(pos, buf, vertCount, lambda, locked, allowed, vAdj);
    applyLaplacianStep(pos, buf, vertCount, mu, locked, allowed, vAdj);
  }
  const nextMesh = {
    positions: pos,
    indices: indices.slice(),
    normals: computeMeshVertexNormals(pos, indices),
  };
  return buildPointCloudData(nextMesh.positions, nextMesh.normals, undefined, nextMesh);
}
