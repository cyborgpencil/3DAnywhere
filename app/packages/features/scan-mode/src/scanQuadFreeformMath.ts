import type { Vec3, Vec3Mm } from '@3da/core';
import { computeMeshVertexNormals } from './scanStlParser';
import type { ScanMeshData } from './scanTypes';

export type SubdivMesh = {
  readonly vertices: Vec3Mm[];
  readonly faces: [number, number, number, number][];
  readonly creaseEdges: Set<string>;
};

export function edgeKey(a: number, b: number): string {
  return a < b ? `${String(a)}:${String(b)}` : `${String(b)}:${String(a)}`;
}

export function add3(a: Vec3, b: Vec3): Vec3Mm {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub3(a: Vec3, b: Vec3): Vec3Mm {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale3(a: Vec3, s: number): Vec3Mm {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

export function normalize3(a: Vec3): Vec3 {
  const len = Math.hypot(a.x, a.y, a.z);
  return len > 1e-10 ? { x: a.x / len, y: a.y / len, z: a.z / len } : { x: 0, y: 0, z: 1 };
}

export function cross3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

function buildAdjacency(mesh: SubdivMesh) {
  const edgeFaces = new Map<string, number[]>();
  const edgeVerts = new Map<string, [number, number]>();
  const vertFaces: number[][] = mesh.vertices.map(() => []);
  const vertEdges: Set<string>[] = mesh.vertices.map(() => new Set<string>());
  mesh.faces.forEach((f, fi) => {
    for (let i = 0; i < 4; i += 1) {
      const a = f[i] ?? 0;
      const b = f[(i + 1) % 4] ?? 0;
      const k = edgeKey(a, b);
      const list = edgeFaces.get(k);
      if (list) list.push(fi);
      else {
        edgeFaces.set(k, [fi]);
        edgeVerts.set(k, [Math.min(a, b), Math.max(a, b)]);
      }
      vertFaces[a]?.push(fi);
      vertEdges[a]?.add(k);
      vertEdges[b]?.add(k);
    }
  });
  return { edgeFaces, edgeVerts, vertFaces, vertEdges };
}

function computeNextVertPos(
  vi: number,
  orig: Vec3Mm,
  adj: ReturnType<typeof buildAdjacency>,
  facePts: readonly Vec3Mm[],
  mesh: SubdivMesh,
): Vec3Mm {
  const incident = [...(adj.vertEdges[vi] ?? [])];
  const boundaryOrCrease = incident.filter((k) => {
    const fList = adj.edgeFaces.get(k) ?? [];
    return mesh.creaseEdges.has(k) || fList.length < 2;
  });
  if (boundaryOrCrease.length >= 2) {
    if (boundaryOrCrease.length >= 3) return { ...orig };
    const k0 = adj.edgeVerts.get(boundaryOrCrease[0] ?? '');
    const k1 = adj.edgeVerts.get(boundaryOrCrease[1] ?? '');
    if (!k0 || !k1) return { ...orig };
    const n0 = mesh.vertices[k0[0] === vi ? k0[1] : k0[0]] ?? orig;
    const n1 = mesh.vertices[k1[0] === vi ? k1[1] : k1[0]] ?? orig;
    return scale3(add3(add3(scale3(orig, 6), n0), n1), 1 / 8);
  }
  const fIds = adj.vertFaces[vi] ?? [];
  const n = fIds.length;
  if (n < 3) return { ...orig };
  let fSum: Vec3Mm = { x: 0, y: 0, z: 0 };
  for (const fi of fIds) fSum = add3(fSum, facePts[fi] ?? orig);
  const fAvg = scale3(fSum, 1 / n);
  let rSum: Vec3Mm = { x: 0, y: 0, z: 0 };
  for (const k of incident) {
    const pair = adj.edgeVerts.get(k);
    if (!pair) continue;
    const v0 = mesh.vertices[pair[0]] ?? orig;
    const v1 = mesh.vertices[pair[1]] ?? orig;
    rSum = add3(rSum, scale3(add3(v0, v1), 0.5));
  }
  const rAvg = scale3(rSum, 1 / Math.max(1, incident.length));
  return scale3(add3(add3(fAvg, scale3(rAvg, 2)), scale3(orig, n - 3)), 1 / n);
}

/** One Catmull-Clark subdivision pass honoring Hoppe/DeRose sharp crease and boundary rules. */
export function catmullClarkStep(mesh: SubdivMesh): SubdivMesh {
  const adj = buildAdjacency(mesh);
  const facePts = mesh.faces.map((f) => {
    let sum: Vec3Mm = { x: 0, y: 0, z: 0 };
    for (const vi of f) sum = add3(sum, mesh.vertices[vi] ?? { x: 0, y: 0, z: 0 });
    return scale3(sum, 0.25);
  });
  const nextVerts = mesh.vertices.map((v, vi) => computeNextVertPos(vi, v, adj, facePts, mesh));
  const facePtIdx = facePts.map((fp) => {
    const idx = nextVerts.length;
    nextVerts.push(fp);
    return idx;
  });
  const edgePtIdx = new Map<string, number>();
  const nextCreases = new Set<string>();
  for (const [k, pair] of adj.edgeVerts.entries()) {
    const v0 = mesh.vertices[pair[0]] ?? { x: 0, y: 0, z: 0 };
    const v1 = mesh.vertices[pair[1]] ?? { x: 0, y: 0, z: 0 };
    const fList = adj.edgeFaces.get(k) ?? [];
    const isSharp = mesh.creaseEdges.has(k) || fList.length < 2;
    const mid = scale3(add3(v0, v1), 0.5);
    let ep = mid;
    if (!isSharp && fList.length === 2) {
      const fp0 = facePts[fList[0] ?? 0] ?? mid;
      const fp1 = facePts[fList[1] ?? 0] ?? mid;
      ep = scale3(add3(add3(v0, v1), add3(fp0, fp1)), 0.25);
    }
    const idx = nextVerts.length;
    nextVerts.push(ep);
    edgePtIdx.set(k, idx);
    if (mesh.creaseEdges.has(k)) {
      nextCreases.add(edgeKey(pair[0], idx));
      nextCreases.add(edgeKey(idx, pair[1]));
    }
  }
  const nextFaces: [number, number, number, number][] = [];
  mesh.faces.forEach((f, fi) => {
    const fp = facePtIdx[fi] ?? 0;
    for (let i = 0; i < 4; i += 1) {
      const v = f[i] ?? 0;
      const vNext = f[(i + 1) % 4] ?? 0;
      const vPrev = f[(i + 3) % 4] ?? 0;
      const eNext = edgePtIdx.get(edgeKey(v, vNext)) ?? 0;
      const ePrev = edgePtIdx.get(edgeKey(vPrev, v)) ?? 0;
      nextFaces.push([v, eNext, fp, ePrev]);
    }
  });
  return { vertices: nextVerts, faces: nextFaces, creaseEdges: nextCreases };
}

/** Converts a subdivided quad mesh into indexed triangles with smooth vertex normals. */
export function triangulateQuadMesh(mesh: SubdivMesh): ScanMeshData {
  const positions = new Float32Array(mesh.vertices.length * 3);
  mesh.vertices.forEach((v, i) => {
    positions[i * 3] = v.x;
    positions[i * 3 + 1] = v.y;
    positions[i * 3 + 2] = v.z;
  });
  const indices = new Uint32Array(mesh.faces.length * 6);
  mesh.faces.forEach((f, i) => {
    const o = i * 6;
    indices[o] = f[0];
    indices[o + 1] = f[1];
    indices[o + 2] = f[2];
    indices[o + 3] = f[0];
    indices[o + 4] = f[2];
    indices[o + 5] = f[3];
  });
  return { positions, indices, normals: computeMeshVertexNormals(positions, indices) };
}

/** Computes RMS / P95 / Max / %-within-tol deviation from mesh vertices to a BVH mesh. */
export function computeDeviationStats(
  distances: readonly number[],
  toleranceMm: number,
): {
  readonly rmsMm: number;
  readonly p95Mm: number;
  readonly maxMm: number;
  readonly withinTolPct: number;
} {
  if (distances.length === 0) return { rmsMm: 0, p95Mm: 0, maxMm: 0, withinTolPct: 100 };
  let sumSq = 0;
  let inTol = 0;
  for (const d of distances) {
    sumSq += d * d;
    if (d <= toleranceMm) inTol += 1;
  }
  const sorted = [...distances].sort((a, b) => a - b);
  const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  return {
    rmsMm: Math.sqrt(sumSq / sorted.length),
    p95Mm: sorted[p95Idx] ?? 0,
    maxMm: sorted[sorted.length - 1] ?? 0,
    withinTolPct: (inTol / sorted.length) * 100,
  };
}
