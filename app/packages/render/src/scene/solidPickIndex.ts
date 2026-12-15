import { Box3, BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { isFeatureEnabled } from '@3da/core';
import { canUseBvhWorker, scheduleBvhWorkerBuild } from './bvhWorkerClient';
import type { WorldMeshFaceGroup, WorldSolidMeshData } from './worldSolids';

/** Lightweight per-tessellation metadata usable without constructing a BVH. */
export type SolidPickMetadata = {
  /** Face groups sorted by first triangle, for a binary search from triangle to face id. */
  readonly faceGroups: readonly WorldMeshFaceGroup[];
  /** B-rep vertices: unique end points of the edge polylines, xyz in mm. */
  readonly verticesMm: Float32Array;
  /** Tight local bounding box in mm, used for pick fallback while the BVH builds off-thread. */
  readonly boundingBox: Box3;
};

/** Per-tessellation pick data, cached by `mesh` identity. */
export type SolidPickIndex = {
  /** BVH over the body's triangles (`indirect`, so hit `faceIndex` is the original triangle). */
  readonly bvh: MeshBVH;
  /** Face groups sorted by first triangle, for a binary search from triangle to face id. */
  readonly faceGroups: readonly WorldMeshFaceGroup[];
  /** B-rep vertices: unique end points of the edge polylines, xyz in mm. */
  readonly verticesMm: Float32Array;
};

const cache = new WeakMap<WorldSolidMeshData, SolidPickIndex>();
const metadataCache = new WeakMap<WorldSolidMeshData, SolidPickMetadata>();

function computeBoundingBox(positionsMm: Float32Array): Box3 {
  const box = new Box3();
  if (positionsMm.length < 3) return box;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (let i = 0; i + 2 < positionsMm.length; i += 3) {
    const x = positionsMm[i] ?? 0;
    const y = positionsMm[i + 1] ?? 0;
    const z = positionsMm[i + 2] ?? 0;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  box.min.set(minX, minY, minZ);
  box.max.set(maxX, maxY, maxZ);
  return box;
}

/** Edge polyline end points, merged when closer than `mergeMm` (shared corners). */
export function brepVerticesFromEdges(mesh: WorldSolidMeshData, mergeMm = 1e-4): Float32Array {
  const pos = mesh.edgePositionsMm;
  const groups = mesh.edgeGroups;
  if (pos === undefined || groups === undefined) return new Float32Array(0);
  const seen = new Set<string>();
  const out: number[] = [];
  const key = (i: number) =>
    [pos[i] ?? 0, pos[i + 1] ?? 0, pos[i + 2] ?? 0].map((v) => Math.round(v / mergeMm)).join(',');
  for (const group of groups) {
    if (group.count <= 0) continue;
    for (const point of [group.start, group.start + group.count - 1]) {
      const i = point * 3;
      if (i + 2 >= pos.length) continue;
      const k = key(i);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(pos[i] ?? 0, pos[i + 1] ?? 0, pos[i + 2] ?? 0);
    }
  }
  return new Float32Array(out);
}

/** Face id of a triangle, or undefined when the mesh has no face groups for it. */
export function faceIdForTriangle(
  groups: readonly WorldMeshFaceGroup[],
  triangleIndex: number,
): number | undefined {
  let lo = 0;
  let hi = groups.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const g = groups[mid];
    if (!g) break;
    if (triangleIndex < g.start) hi = mid - 1;
    else if (triangleIndex >= g.start + g.count) lo = mid + 1;
    else return g.faceId;
  }
  return undefined;
}

/** Builds and caches lightweight pick metadata (face groups, B-rep vertices, bbox) without a BVH. */
export function solidPickMetadata(mesh: WorldSolidMeshData): SolidPickMetadata {
  const cached = metadataCache.get(mesh);
  if (cached) return cached;
  const meta: SolidPickMetadata = {
    faceGroups: [...(mesh.faceGroups ?? [])].sort((a, b) => a.start - b.start),
    verticesMm: brepVerticesFromEdges(mesh),
    boundingBox: computeBoundingBox(mesh.positionsMm),
  };
  metadataCache.set(mesh, meta);
  return meta;
}

export function isSolidPickBvhReady(mesh: WorldSolidMeshData): boolean {
  return cache.has(mesh);
}

/** Queues asynchronous BVH construction in `bvhPick.worker.ts` when `bvhWorker` is enabled. */
export function scheduleSolidPickBvh(mesh: WorldSolidMeshData): void {
  if (!isFeatureEnabled('bvhWorker') || cache.has(mesh) || mesh.indices.length < 3) return;
  if (!canUseBvhWorker()) return;
  const meta = solidPickMetadata(mesh);
  void scheduleBvhWorkerBuild(mesh, (bvh) => {
    if (!cache.has(mesh)) {
      cache.set(mesh, { bvh, faceGroups: meta.faceGroups, verticesMm: meta.verticesMm });
    }
  });
}

/**
 * Returns the cached BVH pick index when ready; builds synchronously if `bvhWorker` is off
 * or workers are unavailable; otherwise schedules background construction and returns `null`.
 */
export function tryGetSolidPickIndex(mesh: WorldSolidMeshData): SolidPickIndex | null {
  const cached = cache.get(mesh);
  if (cached) return cached;
  if (!isFeatureEnabled('bvhWorker') || !canUseBvhWorker()) {
    return solidPickIndex(mesh);
  }
  scheduleSolidPickBvh(mesh);
  return null;
}

/** Builds (once per tessellation) the BVH and vertex list used by picking (sync). */
export function solidPickIndex(mesh: WorldSolidMeshData): SolidPickIndex {
  const cached = cache.get(mesh);
  if (cached) return cached;
  const meta = solidPickMetadata(mesh);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(mesh.positionsMm, 3));
  geometry.setIndex(new BufferAttribute(mesh.indices, 1));
  const index: SolidPickIndex = {
    bvh: new MeshBVH(geometry, { indirect: true }),
    faceGroups: meta.faceGroups,
    verticesMm: meta.verticesMm,
  };
  cache.set(mesh, index);
  return index;
}

export { Vector3 };
