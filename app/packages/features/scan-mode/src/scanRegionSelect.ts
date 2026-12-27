import type { Vec3 } from '@3da/core';

export type ScanSelectionOp = 'add' | 'subtract' | 'replace';

export type ScanConnectedComponent = {
  readonly id: number;
  readonly triangleIndices: readonly number[];
  readonly areaMm2: number;
  readonly centroidMm: Vec3;
};

export type TriangleMeta = {
  readonly centroids: Float32Array;
  readonly normals: Float32Array;
  readonly areas: Float32Array;
};

function edgeKey(a: number, b: number): string {
  return a < b ? `${String(a)}:${String(b)}` : `${String(b)}:${String(a)}`;
}

/** Builds undirected edge-to-triangle adjacency lists for fast BFS growing & shrinking. */
export function buildTriangleAdjacency(indices: Uint32Array): readonly (readonly number[])[] {
  const triCount = Math.floor(indices.length / 3);
  const edgeMap = new Map<string, number[]>();
  for (let t = 0; t < triCount; t += 1) {
    const a = indices[t * 3] ?? 0;
    const b = indices[t * 3 + 1] ?? 0;
    const c = indices[t * 3 + 2] ?? 0;
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const k = edgeKey(u, v);
      let list = edgeMap.get(k);
      if (!list) {
        list = [];
        edgeMap.set(k, list);
      }
      list.push(t);
    }
  }
  const adjSets = Array.from({ length: triCount }, () => new Set<number>());
  for (const tris of edgeMap.values()) {
    for (let i = 0; i < tris.length; i += 1) {
      const t0 = tris[i] ?? 0;
      const set0 = adjSets[t0];
      if (!set0) continue;
      for (let j = i + 1; j < tris.length; j += 1) {
        const t1 = tris[j] ?? 0;
        set0.add(t1);
        adjSets[t1]?.add(t0);
      }
    }
  }
  return adjSets.map((s) => Array.from(s));
}

/** Computes triangle centroids, unit face normals, and surface areas in mm². */
export function computeTriangleMeta(positions: Float32Array, indices: Uint32Array): TriangleMeta {
  const triCount = Math.floor(indices.length / 3);
  const centroids = new Float32Array(triCount * 3);
  const normals = new Float32Array(triCount * 3);
  const areas = new Float32Array(triCount);
  for (let t = 0; t < triCount; t += 1) {
    const ia = (indices[t * 3] ?? 0) * 3;
    const ib = (indices[t * 3 + 1] ?? 0) * 3;
    const ic = (indices[t * 3 + 2] ?? 0) * 3;
    const ax = positions[ia] ?? 0;
    const ay = positions[ia + 1] ?? 0;
    const az = positions[ia + 2] ?? 0;
    const bx = positions[ib] ?? 0;
    const by = positions[ib + 1] ?? 0;
    const bz = positions[ib + 2] ?? 0;
    const cx = positions[ic] ?? 0;
    const cy = positions[ic + 1] ?? 0;
    const cz = positions[ic + 2] ?? 0;
    centroids[t * 3] = (ax + bx + cx) / 3;
    centroids[t * 3 + 1] = (ay + by + cy) / 3;
    centroids[t * 3 + 2] = (az + bz + cz) / 3;
    const abx = bx - ax;
    const aby = by - ay;
    const abz = bz - az;
    const acx = cx - ax;
    const acy = cy - ay;
    const acz = cz - az;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    const twiceArea = Math.hypot(nx, ny, nz);
    areas[t] = twiceArea * 0.5;
    const inv = twiceArea > 1e-12 ? 1 / twiceArea : 0;
    normals[t * 3] = nx * inv;
    normals[t * 3 + 1] = ny * inv;
    normals[t * 3 + 2] = nz * inv;
  }
  return { centroids, normals, areas };
}

/** Tap-to-grow region selection BFS using dihedral angle tolerance (degrees). */
export function selectTapToGrow(
  positions: Float32Array,
  indices: Uint32Array,
  seedTri: number,
  maxAngleDeg: number,
): number[] {
  const triCount = Math.floor(indices.length / 3);
  if (seedTri < 0 || seedTri >= triCount) return [];
  const adj = buildTriangleAdjacency(indices);
  const { normals } = computeTriangleMeta(positions, indices);
  const minDot = Math.cos((Math.max(0, Math.min(180, maxAngleDeg)) * Math.PI) / 180);
  const visited = new Uint8Array(triCount);
  visited[seedTri] = 1;
  const queue: number[] = [seedTri];
  const result: number[] = [];
  for (let head = 0; head < queue.length; head += 1) {
    const cur = queue[head] ?? 0;
    result.push(cur);
    const nx = normals[cur * 3] ?? 0;
    const ny = normals[cur * 3 + 1] ?? 0;
    const nz = normals[cur * 3 + 2] ?? 0;
    const neighbors = adj[cur] ?? [];
    for (const next of neighbors) {
      if (visited[next] === 1) continue;
      const dot =
        nx * (normals[next * 3] ?? 0) +
        ny * (normals[next * 3 + 1] ?? 0) +
        nz * (normals[next * 3 + 2] ?? 0);
      if (dot >= minDot) {
        visited[next] = 1;
        queue.push(next);
      }
    }
  }
  return result.sort((a, b) => a - b);
}

/** Selects triangles whose centroid lies within `radiusMm` of `centerMm` (optionally front-facing). */
export function selectByBrushSphere(
  positions: Float32Array,
  indices: Uint32Array,
  centerMm: Vec3,
  radiusMm: number,
  viewDir?: Vec3,
): number[] {
  const triCount = Math.floor(indices.length / 3);
  const { centroids, normals } = computeTriangleMeta(positions, indices);
  const r2 = Math.max(1e-6, radiusMm * radiusMm);
  const out: number[] = [];
  for (let t = 0; t < triCount; t += 1) {
    const dx = (centroids[t * 3] ?? 0) - centerMm.x;
    const dy = (centroids[t * 3 + 1] ?? 0) - centerMm.y;
    const dz = (centroids[t * 3 + 2] ?? 0) - centerMm.z;
    if (dx * dx + dy * dy + dz * dz > r2) continue;
    if (viewDir) {
      const dot =
        (normals[t * 3] ?? 0) * viewDir.x +
        (normals[t * 3 + 1] ?? 0) * viewDir.y +
        (normals[t * 3 + 2] ?? 0) * viewDir.z;
      if (dot > 0.05) continue;
    }
    out.push(t);
  }
  return out;
}

function pointInPolygon2D(
  px: number,
  py: number,
  poly: readonly (readonly [number, number])[],
): boolean {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const pi = poly[i];
    const pj = poly[j];
    if (!pi || !pj) continue;
    const [xi, yi] = pi;
    const [xj, yj] = pj;
    const intersects =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/** Projects triangle centroids through a column-major 4x4 matrix and tests normalized [0,1] lasso. */
export function selectByScreenLasso(
  positions: Float32Array,
  indices: Uint32Array,
  polygon01: readonly (readonly [number, number])[],
  viewProj16: readonly number[],
  viewDir?: Vec3,
): number[] {
  if (polygon01.length < 3 || viewProj16.length < 16) return [];
  const triCount = Math.floor(indices.length / 3);
  const { centroids, normals } = computeTriangleMeta(positions, indices);
  const m = viewProj16;
  const out: number[] = [];
  for (let t = 0; t < triCount; t += 1) {
    if (viewDir) {
      const dot =
        (normals[t * 3] ?? 0) * viewDir.x +
        (normals[t * 3 + 1] ?? 0) * viewDir.y +
        (normals[t * 3 + 2] ?? 0) * viewDir.z;
      if (dot > 0.05) continue;
    }
    const x = centroids[t * 3] ?? 0;
    const y = centroids[t * 3 + 1] ?? 0;
    const z = centroids[t * 3 + 2] ?? 0;
    const w = (m[3] ?? 0) * x + (m[7] ?? 0) * y + (m[11] ?? 0) * z + (m[15] ?? 1);
    if (Math.abs(w) < 1e-9) continue;
    const ndcX = ((m[0] ?? 0) * x + (m[4] ?? 0) * y + (m[8] ?? 0) * z + (m[12] ?? 0)) / w;
    const ndcY = ((m[1] ?? 0) * x + (m[5] ?? 0) * y + (m[9] ?? 0) * z + (m[13] ?? 0)) / w;
    const ndcZ = ((m[2] ?? 0) * x + (m[6] ?? 0) * y + (m[10] ?? 0) * z + (m[14] ?? 0)) / w;
    if (ndcZ < -1 || ndcZ > 1) continue;
    const sx = (ndcX + 1) * 0.5;
    const sy = (1 - ndcY) * 0.5;
    if (pointInPolygon2D(sx, sy, polygon01)) out.push(t);
  }
  return out;
}

class UnionFind {
  private readonly parent: Int32Array;
  constructor(size: number) {
    this.parent = new Int32Array(size);
    for (let i = 0; i < size; i += 1) this.parent[i] = i;
  }
  find(x: number): number {
    let r = x;
    while (this.parent[r] !== r) r = this.parent[r] ?? r;
    let c = x;
    while (this.parent[c] !== r) {
      const next = this.parent[c] ?? r;
      this.parent[c] = r;
      c = next;
    }
    return r;
  }
  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent[rb] = ra;
  }
}

/** Finds connected triangle components via union-find over shared vertices, sorted largest-first. */
export function findConnectedComponents(
  positions: Float32Array,
  indices: Uint32Array,
): ScanConnectedComponent[] {
  const triCount = Math.floor(indices.length / 3);
  if (triCount === 0) return [];
  const vertCount = Math.max(1, Math.floor(positions.length / 3));
  const uf = new UnionFind(vertCount);
  for (let t = 0; t < triCount; t += 1) {
    const a = indices[t * 3] ?? 0;
    const b = indices[t * 3 + 1] ?? 0;
    const c = indices[t * 3 + 2] ?? 0;
    uf.union(a, b);
    uf.union(b, c);
  }
  const { centroids, areas } = computeTriangleMeta(positions, indices);
  const groups = new Map<
    number,
    { tris: number[]; area: number; sx: number; sy: number; sz: number }
  >();
  for (let t = 0; t < triCount; t += 1) {
    const root = uf.find(indices[t * 3] ?? 0);
    let g = groups.get(root);
    if (!g) {
      g = { tris: [], area: 0, sx: 0, sy: 0, sz: 0 };
      groups.set(root, g);
    }
    g.tris.push(t);
    g.area += areas[t] ?? 0;
    g.sx += centroids[t * 3] ?? 0;
    g.sy += centroids[t * 3 + 1] ?? 0;
    g.sz += centroids[t * 3 + 2] ?? 0;
  }
  return Array.from(groups.values())
    .sort((a, b) => b.tris.length - a.tris.length || b.area - a.area)
    .map((g, idx) => ({
      id: idx,
      triangleIndices: g.tris,
      areaMm2: g.area,
      centroidMm: {
        x: g.sx / g.tris.length,
        y: g.sy / g.tris.length,
        z: g.sz / g.tris.length,
      },
    }));
}

/** Selects the entire connected component containing `seedTri`. */
export function selectConnectedComponent(
  positions: Float32Array,
  indices: Uint32Array,
  seedTri: number,
): number[] {
  const comps = findConnectedComponents(positions, indices);
  for (const comp of comps) {
    if (comp.triangleIndices.includes(seedTri)) return [...comp.triangleIndices];
  }
  return [];
}

/** Combines `current` and `incoming` selection masks using add, subtract, or replace semantics. */
export function applySelectionOp(
  current: readonly number[],
  incoming: readonly number[],
  op: ScanSelectionOp,
  totalTriangles: number,
): number[] {
  if (op === 'replace') {
    return Array.from(new Set(incoming.filter((t) => t >= 0 && t < totalTriangles))).sort(
      (a, b) => a - b,
    );
  }
  const set = new Set(current.filter((t) => t >= 0 && t < totalTriangles));
  for (const t of incoming) {
    if (t < 0 || t >= totalTriangles) continue;
    if (op === 'add') set.add(t);
    else set.delete(t);
  }
  return Array.from(set).sort((a, b) => a - b);
}

/** Expands selection by one ring of edge-adjacent triangles. */
export function growSelection(
  current: readonly number[],
  adj: readonly (readonly number[])[],
): number[] {
  const set = new Set(current);
  for (const t of current) {
    for (const n of adj[t] ?? []) set.add(n);
  }
  return Array.from(set).sort((a, b) => a - b);
}

/** Shrinks selection by dropping triangles adjacent to any unselected triangle. */
export function shrinkSelection(
  current: readonly number[],
  adj: readonly (readonly number[])[],
): number[] {
  const set = new Set(current);
  return current
    .filter((t) => {
      const neighbors = adj[t] ?? [];
      return neighbors.length > 0 && neighbors.every((n) => set.has(n));
    })
    .sort((a, b) => a - b);
}

/** Inverts a triangle selection mask against `totalTriangles`. */
export function invertSelection(current: readonly number[], totalTriangles: number): number[] {
  const set = new Set(current);
  const out: number[] = [];
  for (let t = 0; t < totalTriangles; t += 1) {
    if (!set.has(t)) out.push(t);
  }
  return out;
}
