import type { ScanThickenOptions, ScanThickenResult } from './scanSurfaceTypes';
import type { ScanMeshData } from './scanTypes';

function weldMeshVertices(mesh: ScanMeshData): {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
} {
  const map = new Map<string, number>();
  const posArr: number[] = [];
  const remap = new Uint32Array(Math.floor(mesh.positions.length / 3));
  for (let i = 0; i < remap.length; i += 1) {
    const x = mesh.positions[i * 3] ?? 0;
    const y = mesh.positions[i * 3 + 1] ?? 0;
    const z = mesh.positions[i * 3 + 2] ?? 0;
    const key = `${String(Math.round(x * 1e4))}:${String(Math.round(y * 1e4))}:${String(Math.round(z * 1e4))}`;
    const hit = map.get(key);
    if (hit !== undefined) {
      remap[i] = hit;
    } else {
      const id = posArr.length / 3;
      posArr.push(x, y, z);
      map.set(key, id);
      remap[i] = id;
    }
  }
  const idxArr: number[] = [];
  for (let i = 0; i + 2 < mesh.indices.length; i += 3) {
    const a = remap[mesh.indices[i] ?? 0] ?? 0;
    const b = remap[mesh.indices[i + 1] ?? 0] ?? 0;
    const c = remap[mesh.indices[i + 2] ?? 0] ?? 0;
    if (a !== b && b !== c && a !== c) idxArr.push(a, b, c);
  }
  return { positions: new Float32Array(posArr), indices: new Uint32Array(idxArr) };
}

function computeAreaWeightedNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
  const normals = new Float32Array(positions.length);
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const i0 = indices[i] ?? 0;
    const i1 = indices[i + 1] ?? 0;
    const i2 = indices[i + 2] ?? 0;
    const ax = (positions[i1 * 3] ?? 0) - (positions[i0 * 3] ?? 0);
    const ay = (positions[i1 * 3 + 1] ?? 0) - (positions[i0 * 3 + 1] ?? 0);
    const az = (positions[i1 * 3 + 2] ?? 0) - (positions[i0 * 3 + 2] ?? 0);
    const bx = (positions[i2 * 3] ?? 0) - (positions[i0 * 3] ?? 0);
    const by = (positions[i2 * 3 + 1] ?? 0) - (positions[i0 * 3 + 1] ?? 0);
    const bz = (positions[i2 * 3 + 2] ?? 0) - (positions[i0 * 3 + 2] ?? 0);
    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;
    for (const vi of [i0, i1, i2]) {
      normals[vi * 3] = (normals[vi * 3] ?? 0) + nx;
      normals[vi * 3 + 1] = (normals[vi * 3 + 1] ?? 0) + ny;
      normals[vi * 3 + 2] = (normals[vi * 3 + 2] ?? 0) + nz;
    }
  }
  for (let i = 0; i + 2 < normals.length; i += 3) {
    const l = Math.hypot(normals[i] ?? 0, normals[i + 1] ?? 0, normals[i + 2] ?? 0);
    if (l > 1e-10) {
      normals[i] = (normals[i] ?? 0) / l;
      normals[i + 1] = (normals[i + 1] ?? 0) / l;
      normals[i + 2] = (normals[i + 2] ?? 0) / l;
    } else normals[i + 2] = 1;
  }
  return normals;
}

function taubinSmoothPositions(
  positions: Float32Array,
  indices: Uint32Array,
  iterations: number,
): Float32Array {
  if (iterations <= 0) return positions;
  const vCount = Math.floor(positions.length / 3);
  const adj: Set<number>[] = Array.from({ length: vCount }, () => new Set<number>());
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i] ?? 0;
    const b = indices[i + 1] ?? 0;
    const c = indices[i + 2] ?? 0;
    adj[a]?.add(b);
    adj[a]?.add(c);
    adj[b]?.add(a);
    adj[b]?.add(c);
    adj[c]?.add(a);
    adj[c]?.add(b);
  }
  let cur: Float32Array = positions.slice();
  const applyStep = (src: Float32Array, w: number): Float32Array => {
    const dst = src.slice();
    for (let v = 0; v < vCount; v += 1) {
      const nbrs = adj[v];
      if (!nbrs || nbrs.size === 0) continue;
      let mx = 0;
      let my = 0;
      let mz = 0;
      for (const n of nbrs) {
        mx += src[n * 3] ?? 0;
        my += src[n * 3 + 1] ?? 0;
        mz += src[n * 3 + 2] ?? 0;
      }
      mx /= nbrs.size;
      my /= nbrs.size;
      mz /= nbrs.size;
      dst[v * 3] = (src[v * 3] ?? 0) + w * (mx - (src[v * 3] ?? 0));
      dst[v * 3 + 1] = (src[v * 3 + 1] ?? 0) + w * (my - (src[v * 3 + 1] ?? 0));
      dst[v * 3 + 2] = (src[v * 3 + 2] ?? 0) + w * (mz - (src[v * 3 + 2] ?? 0));
    }
    return dst;
  };
  for (let it = 0; it < iterations; it += 1) {
    cur = applyStep(cur, 0.35);
    cur = applyStep(cur, -0.32);
  }
  return new Float32Array(cur);
}

function collectBoundaryDirectedEdges(
  indices: Uint32Array,
): { readonly a: number; readonly b: number }[] {
  const counts = new Map<string, { a: number; b: number; count: number }>();
  const add = (u: number, v: number) => {
    const key = u < v ? `${String(u)}:${String(v)}` : `${String(v)}:${String(u)}`;
    const hit = counts.get(key);
    if (hit) hit.count += 1;
    else counts.set(key, { a: u, b: v, count: 1 });
  };
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const i0 = indices[i] ?? 0;
    const i1 = indices[i + 1] ?? 0;
    const i2 = indices[i + 2] ?? 0;
    add(i0, i1);
    add(i1, i2);
    add(i2, i0);
  }
  const boundary: { a: number; b: number }[] = [];
  for (const e of counts.values()) {
    if (e.count === 1) boundary.push({ a: e.a, b: e.b });
  }
  return boundary;
}

function computeSignedVolumeMm3(positions: Float32Array, indices: Uint32Array): number {
  let vol6 = 0;
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = (indices[i] ?? 0) * 3;
    const b = (indices[i + 1] ?? 0) * 3;
    const c = (indices[i + 2] ?? 0) * 3;
    const ax = positions[a] ?? 0;
    const ay = positions[a + 1] ?? 0;
    const az = positions[a + 2] ?? 0;
    const bx = positions[b] ?? 0;
    const by = positions[b + 1] ?? 0;
    const bz = positions[b + 2] ?? 0;
    const cx = positions[c] ?? 0;
    const cy = positions[c + 1] ?? 0;
    const cz = positions[c + 2] ?? 0;
    vol6 += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  return vol6 / 6;
}

function checkEdgeManifold(indices: Uint32Array): {
  readonly boundaryEdgeCount: number;
  readonly nonManifoldEdgeCount: number;
} {
  const counts = new Map<string, number>();
  const add = (u: number, v: number) => {
    const key = u < v ? `${String(u)}:${String(v)}` : `${String(v)}:${String(u)}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  };
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i] ?? 0;
    const b = indices[i + 1] ?? 0;
    const c = indices[i + 2] ?? 0;
    add(a, b);
    add(b, c);
    add(c, a);
  }
  let boundaryEdgeCount = 0;
  let nonManifoldEdgeCount = 0;
  for (const c of counts.values()) {
    if (c === 1) boundaryEdgeCount += 1;
    else if (c > 2) nonManifoldEdgeCount += 1;
  }
  return { boundaryEdgeCount, nonManifoldEdgeCount };
}

function findInvertedTriangles(
  origPos: Float32Array,
  dispPos: Float32Array,
  indices: Uint32Array,
): number[] {
  const inverted: number[] = [];
  const triCount = Math.floor(indices.length / 3);
  const triNorm = (pos: Float32Array, t: number): readonly [number, number, number, number] => {
    const i0 = (indices[t * 3] ?? 0) * 3;
    const i1 = (indices[t * 3 + 1] ?? 0) * 3;
    const i2 = (indices[t * 3 + 2] ?? 0) * 3;
    const ax = (pos[i1] ?? 0) - (pos[i0] ?? 0);
    const ay = (pos[i1 + 1] ?? 0) - (pos[i0 + 1] ?? 0);
    const az = (pos[i1 + 2] ?? 0) - (pos[i0 + 2] ?? 0);
    const bx = (pos[i2] ?? 0) - (pos[i0] ?? 0);
    const by = (pos[i2 + 1] ?? 0) - (pos[i0 + 1] ?? 0);
    const bz = (pos[i2 + 2] ?? 0) - (pos[i0 + 2] ?? 0);
    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;
    return [nx, ny, nz, Math.hypot(nx, ny, nz)];
  };
  for (let t = 0; t < triCount; t += 1) {
    const [ox, oy, oz, ol] = triNorm(origPos, t);
    const [dx, dy, dz, dl] = triNorm(dispPos, t);
    if (ol < 1e-8) continue;
    if (dl < 1e-8 || ox * dx + oy * dy + oz * dz < 0) inverted.push(t);
  }
  return inverted;
}

function buildThickenedShellAndMetrics(
  positions: Float32Array,
  weldedIndices: Uint32Array,
  vCount: number,
  topPos: Float32Array,
  bottomPos: Float32Array,
  thickness: number,
) {
  const boundaryEdges = collectBoundaryDirectedEdges(weldedIndices);
  const idxArr: number[] = [];
  for (let i = 0; i + 2 < weldedIndices.length; i += 3) {
    idxArr.push(weldedIndices[i] ?? 0, weldedIndices[i + 1] ?? 0, weldedIndices[i + 2] ?? 0);
  }
  for (let i = 0; i + 2 < weldedIndices.length; i += 3) {
    idxArr.push(
      vCount + (weldedIndices[i] ?? 0),
      vCount + (weldedIndices[i + 2] ?? 0),
      vCount + (weldedIndices[i + 1] ?? 0),
    );
  }
  for (const e of boundaryEdges) {
    idxArr.push(e.b, e.a, vCount + e.a, e.b, vCount + e.a, vCount + e.b);
  }
  const indices = new Uint32Array(idxArr);
  let volumeMm3 = computeSignedVolumeMm3(positions, indices);
  if (volumeMm3 < 0) {
    for (let i = 0; i + 2 < indices.length; i += 3) {
      const tmp = indices[i + 1] as number;
      indices[i + 1] = indices[i + 2] as number;
      indices[i + 2] = tmp;
    }
    volumeMm3 = -volumeMm3;
  }
  const edgeStats = checkEdgeManifold(indices);
  let minThicknessMm = Infinity;
  for (let v = 0; v < vCount; v += 1) {
    const d = Math.hypot(
      (topPos[v * 3] ?? 0) - (bottomPos[v * 3] ?? 0),
      (topPos[v * 3 + 1] ?? 0) - (bottomPos[v * 3 + 1] ?? 0),
      (topPos[v * 3 + 2] ?? 0) - (bottomPos[v * 3 + 2] ?? 0),
    );
    if (d < minThicknessMm) minThicknessMm = d;
  }
  return {
    indices,
    volumeMm3,
    edgeStats,
    minThicknessMm: Number.isFinite(minThicknessMm) ? minThicknessMm : thickness,
  };
}

/**
 * Offsets and thickens an open or holed surface patch along smooth vertex normals
 * into a closed manifold solid, flagging any inverted/self-intersecting triangles.
 */
export function offsetAndThickenSurface(
  mesh: ScanMeshData,
  opts: ScanThickenOptions,
): ScanThickenResult {
  const thickness = Math.max(0.05, opts.thicknessMm);
  const gap = opts.offsetMm;
  const bottomDist =
    opts.direction === 'outside'
      ? gap
      : opts.direction === 'inside'
        ? gap - thickness
        : gap - thickness * 0.5;
  const topDist =
    opts.direction === 'outside'
      ? gap + thickness
      : opts.direction === 'inside'
        ? gap
        : gap + thickness * 0.5;

  const welded = weldMeshVertices(mesh);
  const vCount = Math.floor(welded.positions.length / 3);
  const normals = computeAreaWeightedNormals(welded.positions, welded.indices);
  const rawBottom = new Float32Array(welded.positions.length);
  const rawTop = new Float32Array(welded.positions.length);
  for (let i = 0; i < vCount * 3; i += 1) {
    const p = welded.positions[i] ?? 0;
    const n = normals[i] ?? 0;
    rawBottom[i] = p + n * bottomDist;
    rawTop[i] = p + n * topDist;
  }
  const iters = Math.max(0, Math.min(6, opts.smoothOffsetIters ?? 0));
  const bottomPos = iters > 0 ? taubinSmoothPositions(rawBottom, welded.indices, iters) : rawBottom;
  const topPos = iters > 0 ? taubinSmoothPositions(rawTop, welded.indices, iters) : rawTop;
  const invertedTriangleIndices = Array.from(
    new Set([
      ...findInvertedTriangles(welded.positions, bottomPos, welded.indices),
      ...findInvertedTriangles(welded.positions, topPos, welded.indices),
    ]),
  ).sort((a, b) => a - b);
  const positions = new Float32Array(vCount * 6);
  positions.set(topPos, 0);
  positions.set(bottomPos, vCount * 3);
  const built = buildThickenedShellAndMetrics(
    positions,
    welded.indices,
    vCount,
    topPos,
    bottomPos,
    thickness,
  );
  const watertight =
    built.edgeStats.boundaryEdgeCount === 0 &&
    built.edgeStats.nonManifoldEdgeCount === 0 &&
    built.volumeMm3 > 0;
  const warning =
    invertedTriangleIndices.length > 0
      ? `${String(invertedTriangleIndices.length)} triangles inverted or self-intersecting — reduce offset or enable smoothing.`
      : !watertight
        ? `Solid not watertight (${String(built.edgeStats.boundaryEdgeCount)} open, ${String(built.edgeStats.nonManifoldEdgeCount)} non-manifold edges).`
        : null;
  return {
    mesh: {
      positions,
      indices: built.indices,
      normals: computeAreaWeightedNormals(positions, built.indices),
    },
    watertight,
    boundaryEdgeCount: built.edgeStats.boundaryEdgeCount,
    nonManifoldEdgeCount: built.edgeStats.nonManifoldEdgeCount,
    invertedTriangleIndices,
    volumeMm3: built.volumeMm3,
    minThicknessMm: built.minThicknessMm,
    warning,
  };
}
