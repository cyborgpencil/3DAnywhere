import type { ScanBoundsMm } from '@3da/core';
import { computeScanBounds, buildPointCloudData } from './scanParsers';
import type { ScanMeshData, ScanPointCloudData } from './scanTypes';

type Bucket = {
  count: number;
  sx: number;
  sy: number;
  sz: number;
  nx: number;
  ny: number;
  nz: number;
  r: number;
  g: number;
  b: number;
};

function countOccupiedVoxels(
  positions: Float32Array,
  bounds: ScanBoundsMm,
  cell: number,
  sampleLimit: number,
): number {
  const n = Math.floor(positions.length / 3);
  const step = Math.max(1, Math.floor(n / sampleLimit));
  const seen = new Set<string>();
  for (let i = 0; i < n; i += step) {
    const s = i * 3;
    const gx = Math.floor(((positions[s] ?? 0) - bounds.minX) / cell);
    const gy = Math.floor(((positions[s + 1] ?? 0) - bounds.minY) / cell);
    const gz = Math.floor(((positions[s + 2] ?? 0) - bounds.minZ) / cell);
    seen.add(`${String(gx)},${String(gy)},${String(gz)}`);
  }
  return seen.size;
}

function resolveVoxelSize(positions: Float32Array, bounds: ScanBoundsMm, target: number): number {
  const n = Math.floor(positions.length / 3);
  const maxSpan = Math.max(
    1e-2,
    bounds.maxX - bounds.minX,
    bounds.maxY - bounds.minY,
    bounds.maxZ - bounds.minZ,
  );
  let lo = maxSpan / Math.max(n, 2);
  let hi = maxSpan;
  let bestCell = lo;
  let bestDiff = Infinity;
  for (let step = 0; step < 10; step += 1) {
    const mid = (lo + hi) * 0.5;
    const est = countOccupiedVoxels(positions, bounds, mid, 50_000);
    const diff = Math.abs(est - target);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestCell = mid;
    }
    if (est > target) lo = mid;
    else hi = mid;
  }
  return Math.max(1e-4, bestCell);
}

/** Deterministic spatial voxel-grid downsampling preserving averaged positions, normals, and RGB colors. */
export function voxelDecimatePoints(
  positions: Float32Array,
  normals: Float32Array | undefined,
  colors: Uint8Array | undefined,
  targetPoints: number,
): ScanPointCloudData {
  const n = Math.floor(positions.length / 3);
  const target = Math.max(4, Math.floor(targetPoints));
  if (n <= target) return buildPointCloudData(positions, normals, colors);
  const bounds = computeScanBounds(positions);
  const cell = resolveVoxelSize(positions, bounds, target);
  const cells = new Map<string, Bucket>();

  for (let i = 0; i < n; i += 1) {
    const s = i * 3;
    const x = positions[s] ?? 0;
    const y = positions[s + 1] ?? 0;
    const z = positions[s + 2] ?? 0;
    const k = `${String(Math.floor((x - bounds.minX) / cell))},${String(Math.floor((y - bounds.minY) / cell))},${String(Math.floor((z - bounds.minZ) / cell))}`;
    let b = cells.get(k);
    if (!b) {
      b = { count: 0, sx: 0, sy: 0, sz: 0, nx: 0, ny: 0, nz: 0, r: 0, g: 0, b: 0 };
      cells.set(k, b);
    }
    b.count += 1;
    b.sx += x;
    b.sy += y;
    b.sz += z;
    if (normals) {
      b.nx += normals[s] ?? 0;
      b.ny += normals[s + 1] ?? 0;
      b.nz += normals[s + 2] ?? 0;
    }
    if (colors) {
      b.r += colors[s] ?? 200;
      b.g += colors[s + 1] ?? 200;
      b.b += colors[s + 2] ?? 200;
    }
  }
  const outPos = new Float32Array(cells.size * 3);
  const outNrm = normals ? new Float32Array(cells.size * 3) : undefined;
  const outCol = colors ? new Uint8Array(cells.size * 3) : undefined;
  let idx = 0;
  for (const b of cells.values()) {
    const d = idx * 3;
    outPos[d] = b.sx / b.count;
    outPos[d + 1] = b.sy / b.count;
    outPos[d + 2] = b.sz / b.count;
    if (outNrm) {
      const len = Math.hypot(b.nx, b.ny, b.nz) || 1;
      outNrm[d] = b.nx / len;
      outNrm[d + 1] = b.ny / len;
      outNrm[d + 2] = b.nz / len;
    }
    if (outCol) {
      outCol[d] = Math.round(b.r / b.count);
      outCol[d + 1] = Math.round(b.g / b.count);
      outCol[d + 2] = Math.round(b.b / b.count);
    }
    idx += 1;
  }
  return buildPointCloudData(outPos, outNrm, outCol);
}

function computeVertexNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
  const normals = new Float32Array(positions.length);
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = (indices[t] ?? 0) * 3;
    const b = (indices[t + 1] ?? 0) * 3;
    const c = (indices[t + 2] ?? 0) * 3;
    const abx = (positions[b] ?? 0) - (positions[a] ?? 0);
    const aby = (positions[b + 1] ?? 0) - (positions[a + 1] ?? 0);
    const abz = (positions[b + 2] ?? 0) - (positions[a + 2] ?? 0);
    const acx = (positions[c] ?? 0) - (positions[a] ?? 0);
    const acy = (positions[c + 1] ?? 0) - (positions[a + 1] ?? 0);
    const acz = (positions[c + 2] ?? 0) - (positions[a + 2] ?? 0);
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    for (const v of [a, b, c]) {
      normals[v] = (normals[v] ?? 0) + nx;
      normals[v + 1] = (normals[v + 1] ?? 0) + ny;
      normals[v + 2] = (normals[v + 2] ?? 0) + nz;
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const len = Math.hypot(normals[i] ?? 0, normals[i + 1] ?? 0, normals[i + 2] ?? 0) || 1;
    normals[i] = (normals[i] ?? 0) / len;
    normals[i + 1] = (normals[i + 1] ?? 0) / len;
    normals[i + 2] = (normals[i + 2] ?? 1) / len;
  }
  return normals;
}

function clusterMeshOnce(mesh: ScanMeshData, bounds: ScanBoundsMm, cell: number): ScanMeshData {
  const triCount = Math.floor(mesh.indices.length / 3);
  const vertCount = Math.floor(mesh.positions.length / 3);
  const vertToCluster = new Int32Array(vertCount);
  const clusterMap = new Map<string, number>();
  const sumPos: number[] = [];
  const counts: number[] = [];
  for (let i = 0; i < vertCount; i += 1) {
    const s = i * 3;
    const x = mesh.positions[s] ?? 0;
    const y = mesh.positions[s + 1] ?? 0;
    const z = mesh.positions[s + 2] ?? 0;
    const key = `${String(Math.floor((x - bounds.minX) / cell))},${String(Math.floor((y - bounds.minY) / cell))},${String(Math.floor((z - bounds.minZ) / cell))}`;
    let cid = clusterMap.get(key);
    if (cid === undefined) {
      cid = counts.length;
      clusterMap.set(key, cid);
      sumPos.push(0, 0, 0);
      counts.push(0);
    }
    vertToCluster[i] = cid;
    sumPos[cid * 3] = (sumPos[cid * 3] ?? 0) + x;
    sumPos[cid * 3 + 1] = (sumPos[cid * 3 + 1] ?? 0) + y;
    sumPos[cid * 3 + 2] = (sumPos[cid * 3 + 2] ?? 0) + z;
    counts[cid] = (counts[cid] ?? 0) + 1;
  }
  const outPos = new Float32Array(counts.length * 3);
  for (let c = 0; c < counts.length; c += 1) {
    const cnt = counts[c] ?? 1;
    outPos[c * 3] = (sumPos[c * 3] ?? 0) / cnt;
    outPos[c * 3 + 1] = (sumPos[c * 3 + 1] ?? 0) / cnt;
    outPos[c * 3 + 2] = (sumPos[c * 3 + 2] ?? 0) / cnt;
  }
  const outIdx: number[] = [];
  for (let t = 0; t < triCount; t += 1) {
    const a = vertToCluster[mesh.indices[t * 3] ?? 0] ?? 0;
    const b = vertToCluster[mesh.indices[t * 3 + 1] ?? 0] ?? 0;
    const c = vertToCluster[mesh.indices[t * 3 + 2] ?? 0] ?? 0;
    if (a !== b && b !== c && c !== a) outIdx.push(a, b, c);
  }
  if (outIdx.length < 3) return mesh;
  const indices = new Uint32Array(outIdx);
  return { positions: outPos, indices, normals: computeVertexNormals(outPos, indices) };
}

/** Vertex-clustering mesh decimation preserving topology without degenerate triangles. */
export function decimateMesh(mesh: ScanMeshData, targetFaces: number): ScanMeshData {
  const triCount = Math.floor(mesh.indices.length / 3);
  const target = Math.max(2, Math.floor(targetFaces));
  if (triCount <= target) return mesh;
  const bounds = computeScanBounds(mesh.positions);
  const spans = [
    bounds.maxX - bounds.minX,
    bounds.maxY - bounds.minY,
    bounds.maxZ - bounds.minZ,
  ].sort((a, b) => a - b);
  const minS = spans[0] ?? 0;
  const midS = Math.max(1e-3, spans[1] ?? 1);
  const maxS = Math.max(1e-3, spans[2] ?? 1);
  const targetVerts = Math.max(3, Math.ceil(target * 0.55));
  let cell =
    minS < maxS * 0.05
      ? Math.sqrt((midS * maxS) / targetVerts)
      : Math.cbrt((Math.max(1e-3, minS) * midS * maxS) / targetVerts);

  let best = mesh;
  for (let step = 0; step < 6; step += 1) {
    const candidate = clusterMeshOnce(mesh, bounds, Math.max(1e-3, cell));
    const candTris = candidate.indices.length / 3;
    if (candTris < triCount && candTris >= 2) {
      best = candidate;
      if (candTris <= target) break;
    }
    cell *= 1.45;
  }
  return best;
}

function subdivideLongEdges(
  posList: number[],
  idxList: readonly number[],
  maxEdge: number,
): number[] {
  const maxSplits = Math.max(64, idxList.length);
  const nextIndices: number[] = [];
  const edgeMid = new Map<string, number>();
  const getMid = (a: number, b: number): number => {
    const k = `${String(Math.min(a, b))}:${String(Math.max(a, b))}`;
    const existing = edgeMid.get(k);
    if (existing !== undefined) return existing;
    const nid = posList.length / 3;
    posList.push(
      ((posList[a * 3] ?? 0) + (posList[b * 3] ?? 0)) * 0.5,
      ((posList[a * 3 + 1] ?? 0) + (posList[b * 3 + 1] ?? 0)) * 0.5,
      ((posList[a * 3 + 2] ?? 0) + (posList[b * 3 + 2] ?? 0)) * 0.5,
    );
    edgeMid.set(k, nid);
    return nid;
  };
  const dist = (a: number, b: number) =>
    Math.hypot(
      (posList[a * 3] ?? 0) - (posList[b * 3] ?? 0),
      (posList[a * 3 + 1] ?? 0) - (posList[b * 3 + 1] ?? 0),
      (posList[a * 3 + 2] ?? 0) - (posList[b * 3 + 2] ?? 0),
    );
  for (let t = 0; t + 2 < idxList.length; t += 3) {
    const a = idxList[t] ?? 0;
    const b = idxList[t + 1] ?? 0;
    const c = idxList[t + 2] ?? 0;
    const dab = dist(a, b);
    const dbc = dist(b, c);
    const dca = dist(c, a);
    if (nextIndices.length / 3 < maxSplits && (dab > maxEdge || dbc > maxEdge || dca > maxEdge)) {
      if (dab >= dbc && dab >= dca) {
        const m = getMid(a, b);
        nextIndices.push(a, m, c, m, b, c);
      } else if (dbc >= dab && dbc >= dca) {
        const m = getMid(b, c);
        nextIndices.push(a, b, m, a, m, c);
      } else {
        const m = getMid(c, a);
        nextIndices.push(a, b, m, m, b, c);
      }
    } else {
      nextIndices.push(a, b, c);
    }
  }
  return nextIndices;
}

function relaxVertices(posList: number[], idxList: readonly number[], passes: number): number[] {
  const vCount = posList.length / 3;
  const neighbors = Array.from({ length: vCount }, () => new Set<number>());
  for (let t = 0; t + 2 < idxList.length; t += 3) {
    const a = idxList[t] ?? 0;
    const b = idxList[t + 1] ?? 0;
    const c = idxList[t + 2] ?? 0;
    neighbors[a]?.add(b).add(c);
    neighbors[b]?.add(a).add(c);
    neighbors[c]?.add(a).add(b);
  }
  let cur = posList;
  for (let p = 0; p < passes; p += 1) {
    const nextPos = [...cur];
    for (let v = 0; v < vCount; v += 1) {
      const nb = neighbors[v];
      if (!nb || nb.size < 3) continue;
      let ax = 0;
      let ay = 0;
      let az = 0;
      for (const j of nb) {
        ax += cur[j * 3] ?? 0;
        ay += cur[j * 3 + 1] ?? 0;
        az += cur[j * 3 + 2] ?? 0;
      }
      const inv = 1 / nb.size;
      const vx = cur[v * 3] ?? 0;
      const vy = cur[v * 3 + 1] ?? 0;
      const vz = cur[v * 3 + 2] ?? 0;
      nextPos[v * 3] = vx + 0.35 * (ax * inv - vx);
      nextPos[v * 3 + 1] = vy + 0.35 * (ay * inv - vy);
      nextPos[v * 3 + 2] = vz + 0.35 * (az * inv - vz);
    }
    cur = nextPos;
  }
  return cur;
}

/** Isotropic remeshing via long-edge midpoint subdivision + tangential Laplacian relaxation. */
export function isotropicRemesh(
  mesh: ScanMeshData,
  targetEdgeMm: number,
  iterations = 2,
): ScanMeshData {
  const maxEdge = Math.max(0.25, targetEdgeMm * (4 / 3));
  const posList = Array.from(mesh.positions);
  const nextIndices = subdivideLongEdges(posList, Array.from(mesh.indices), maxEdge);
  const relaxed = relaxVertices(posList, nextIndices, Math.max(1, Math.min(5, iterations)));
  const positions = new Float32Array(relaxed);
  const indices = new Uint32Array(nextIndices);
  return { positions, indices, normals: computeVertexNormals(positions, indices) };
}
