import type { ScanTransform, Vec3Mm } from '@3da/core';
import {
  add3,
  catmullClarkStep,
  computeDeviationStats,
  cross3,
  edgeKey,
  normalize3,
  scale3,
  sub3,
  triangulateQuadMesh,
  type SubdivMesh,
} from './scanQuadFreeformMath';
import { buildScanMeshBvh, snapPointToMeshBvh, type ScanMeshBvhHandle } from './scanSketch3dSnap';
import type { Scan3DSnapMode } from './scanSurfaceTypes';
import type { ScanMeshData } from './scanTypes';

export type QuadSymmetryAxis = 'none' | 'X' | 'Y' | 'Z';

export type QuadControlVertex = {
  readonly id: string;
  readonly position: Vec3Mm;
  readonly pinned?: boolean | undefined;
};

export type QuadControlEdge = {
  readonly a: number;
  readonly b: number;
  readonly crease: boolean;
};

export type QuadControlFace = readonly [number, number, number, number];

export type QuadControlCage = {
  readonly vertices: readonly QuadControlVertex[];
  readonly edges: readonly QuadControlEdge[];
  readonly faces: readonly QuadControlFace[];
  readonly symmetryAxis: QuadSymmetryAxis;
  readonly symmetryPlaneOffsetMm: number;
  readonly subdivLevels: 1 | 2 | 3;
};

export type QuadSurfaceEvalResult = {
  readonly mesh: ScanMeshData;
  readonly quadCount: number;
  readonly triangleCount: number;
  readonly rmsMm: number;
  readonly p95Mm: number;
  readonly maxMm: number;
  readonly withinTolPct: number;
};

function rebuildEdges(
  faces: readonly QuadControlFace[],
  prevCreases: ReadonlySet<string>,
): QuadControlEdge[] {
  const seen = new Set<string>();
  const out: QuadControlEdge[] = [];
  for (const f of faces) {
    for (let i = 0; i < 4; i += 1) {
      const a = f[i] ?? 0;
      const b = f[(i + 1) % 4] ?? 0;
      const k = edgeKey(a, b);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ a: Math.min(a, b), b: Math.max(a, b), crease: prevCreases.has(k) });
    }
  }
  return out;
}

/** Creates an initial single-quad control cage from 4 ordered 3D corner points. */
export function createQuadPatchFrom4Points(
  pts: readonly [Vec3Mm, Vec3Mm, Vec3Mm, Vec3Mm],
  options?: { readonly symmetryAxis?: QuadSymmetryAxis; readonly subdivLevels?: 1 | 2 | 3 },
): QuadControlCage {
  const vertices: QuadControlVertex[] = pts.map((p, idx) => ({
    id: `v${String(idx)}`,
    position: { x: p.x, y: p.y, z: p.z },
  }));
  const faces: QuadControlFace[] = [[0, 1, 2, 3]];
  return {
    vertices,
    edges: rebuildEdges(faces, new Set()),
    faces,
    symmetryAxis: options?.symmetryAxis ?? 'none',
    symmetryPlaneOffsetMm: 0,
    subdivLevels: options?.subdivLevels ?? 2,
  };
}

/** Seeds a clean 4-corner quad patch projected directly onto a scan mesh (or its bounds). */
export function seedQuadPatchOnScan(
  scanMesh: ScanMeshData,
  transform?: ScanTransform,
  snapMode: Scan3DSnapMode = 'closest',
): QuadControlCage {
  const bvh = buildScanMeshBvh(scanMesh, transform);
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < bvh.positions.length; i += 3) {
    const x = bvh.positions[i] ?? 0;
    const y = bvh.positions[i + 1] ?? 0;
    const z = bvh.positions[i + 2] ?? 0;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const dx = Math.max(4, (maxX - minX) * 0.25);
  const dy = Math.max(4, (maxY - minY) * 0.25);
  const seeds: [Vec3Mm, Vec3Mm, Vec3Mm, Vec3Mm] = [
    { x: cx - dx, y: maxY + 2, z: cz - dy },
    { x: cx + dx, y: maxY + 2, z: cz - dy },
    { x: cx + dx, y: maxY + 2, z: cz + dy },
    { x: cx - dx, y: maxY + 2, z: cz + dy },
  ];
  const snapped = seeds.map((s) =>
    snapMode === 'off'
      ? s
      : snapPointToMeshBvh(bvh, s, { x: cx - s.x, y: -1, z: 0 }, snapMode).point,
  ) as [Vec3Mm, Vec3Mm, Vec3Mm, Vec3Mm];
  if (Math.hypot(snapped[0].x - snapped[1].x, snapped[0].y - snapped[1].y) < 1e-3) {
    return createQuadPatchFrom4Points([
      { x: cx - dx, y: cy, z: cz - dy },
      { x: cx + dx, y: cy, z: cz - dy },
      { x: cx + dx, y: cy, z: cz + dy },
      { x: cx - dx, y: cy, z: cz + dy },
    ]);
  }
  return createQuadPatchFrom4Points(snapped);
}

/** Extrudes an existing cage edge outward along its in-plane normal to add a new quad face. */
export function extrudeQuadEdge(
  cage: QuadControlCage,
  edgeIndex: number,
  distanceMm: number,
  bvh?: ScanMeshBvhHandle,
  snapMode: Scan3DSnapMode = 'off',
): QuadControlCage {
  const edge = cage.edges[edgeIndex];
  if (!edge) return cage;
  const pA = cage.vertices[edge.a]?.position;
  const pB = cage.vertices[edge.b]?.position;
  if (!pA || !pB) return cage;
  const parent = cage.faces.find((f) => f.includes(edge.a) && f.includes(edge.b));
  const eDir = normalize3(sub3(pB, pA));
  let outDir: Vec3Mm = { x: -eDir.y, y: eDir.x, z: 0 };
  if (parent) {
    const faceNormal = normalize3(
      cross3(
        sub3(cage.vertices[parent[1]]?.position ?? pA, cage.vertices[parent[0]]?.position ?? pA),
        sub3(cage.vertices[parent[2]]?.position ?? pA, cage.vertices[parent[0]]?.position ?? pA),
      ),
    );
    const cand = normalize3(cross3(eDir, faceNormal));
    const centroid = scale3(
      parent.reduce((acc, vi) => add3(acc, cage.vertices[vi]?.position ?? pA), {
        x: 0,
        y: 0,
        z: 0,
      }),
      0.25,
    );
    const mid = scale3(add3(pA, pB), 0.5);
    const away = sub3(mid, centroid);
    outDir = cand.x * away.x + cand.y * away.y + cand.z * away.z >= 0 ? cand : scale3(cand, -1);
  }
  const snapIfNeeded = (pt: Vec3Mm): Vec3Mm =>
    bvh && snapMode !== 'off' ? snapPointToMeshBvh(bvh, pt, undefined, snapMode).point : pt;
  const nextId = cage.vertices.length;
  const vC: QuadControlVertex = {
    id: `v${String(nextId)}`,
    position: snapIfNeeded(add3(pB, scale3(outDir, distanceMm))),
  };
  const vD: QuadControlVertex = {
    id: `v${String(nextId + 1)}`,
    position: snapIfNeeded(add3(pA, scale3(outDir, distanceMm))),
  };
  const vertices = [...cage.vertices, vC, vD];
  const faces: QuadControlFace[] = [...cage.faces, [edge.a, edge.b, nextId, nextId + 1]];
  const creases = new Set(cage.edges.filter((e) => e.crease).map((e) => edgeKey(e.a, e.b)));
  return { ...cage, vertices, faces, edges: rebuildEdges(faces, creases) };
}

/** Moves a single control vertex (optionally snapping to the scan BVH) immutably. */
export function moveQuadVertex(
  cage: QuadControlCage,
  vertexIndex: number,
  target: Vec3Mm,
  bvh?: ScanMeshBvhHandle,
  snapMode: Scan3DSnapMode = 'off',
): QuadControlCage {
  if (!cage.vertices[vertexIndex]) return cage;
  const finalPos =
    bvh && snapMode !== 'off' ? snapPointToMeshBvh(bvh, target, undefined, snapMode).point : target;
  return {
    ...cage,
    vertices: cage.vertices.map((v, i) => (i === vertexIndex ? { ...v, position: finalPos } : v)),
  };
}

/** Toggles the sharp-crease flag on a cage edge (Hoppe/DeRose Catmull-Clark crease). */
export function toggleQuadEdgeCrease(cage: QuadControlCage, edgeIndex: number): QuadControlCage {
  if (!cage.edges[edgeIndex]) return cage;
  return {
    ...cage,
    edges: cage.edges.map((e, i) => (i === edgeIndex ? { ...e, crease: !e.crease } : e)),
  };
}

function mirrorPoint(p: Vec3Mm, axis: QuadSymmetryAxis, offset: number): Vec3Mm {
  if (axis === 'X') return { x: 2 * offset - p.x, y: p.y, z: p.z };
  if (axis === 'Y') return { x: p.x, y: 2 * offset - p.y, z: p.z };
  if (axis === 'Z') return { x: p.x, y: p.y, z: 2 * offset - p.z };
  return p;
}

/** Mirrors a cage across its chosen symmetry plane while preserving reversed winding and creases. */
export function applyQuadSymmetry(cage: QuadControlCage): QuadControlCage {
  if (cage.symmetryAxis === 'none') return cage;
  const n = cage.vertices.length;
  const mirroredVerts: QuadControlVertex[] = cage.vertices.map((v, i) => ({
    id: `m${String(i)}`,
    position: mirrorPoint(v.position, cage.symmetryAxis, cage.symmetryPlaneOffsetMm),
  }));
  const mirroredFaces: QuadControlFace[] = cage.faces.map((f) => [
    f[0] + n,
    f[3] + n,
    f[2] + n,
    f[1] + n,
  ]);
  const creases = new Set<string>();
  for (const e of cage.edges) {
    if (!e.crease) continue;
    creases.add(edgeKey(e.a, e.b));
    creases.add(edgeKey(e.a + n, e.b + n));
  }
  const faces = [...cage.faces, ...mirroredFaces];
  return {
    ...cage,
    vertices: [...cage.vertices, ...mirroredVerts],
    faces,
    edges: rebuildEdges(faces, creases),
  };
}

/** Evaluates Catmull-Clark subdivided mesh from a QuadControlCage plus BVH deviation stats. */
export function evaluateCatmullClarkSurface(
  cage: QuadControlCage,
  scanMesh?: ScanMeshData,
  transform?: ScanTransform,
  toleranceMm = 0.5,
): QuadSurfaceEvalResult {
  const effective = cage.symmetryAxis === 'none' ? cage : applyQuadSymmetry(cage);
  let subdiv: SubdivMesh = {
    vertices: effective.vertices.map((v) => ({ ...v.position })),
    faces: effective.faces.map((f) => [f[0], f[1], f[2], f[3]]),
    creaseEdges: new Set(effective.edges.filter((e) => e.crease).map((e) => edgeKey(e.a, e.b))),
  };
  for (let lv = 0; lv < effective.subdivLevels; lv += 1) subdiv = catmullClarkStep(subdiv);
  const mesh = triangulateQuadMesh(subdiv);
  const dists: number[] = [];
  if (scanMesh) {
    const bvh = buildScanMeshBvh(scanMesh, transform);
    for (const v of subdiv.vertices) {
      dists.push(snapPointToMeshBvh(bvh, v, undefined, 'closest').distanceMm);
    }
  }
  const stats = computeDeviationStats(dists, toleranceMm);
  return {
    mesh,
    quadCount: subdiv.faces.length,
    triangleCount: subdiv.faces.length * 2,
    ...stats,
  };
}
