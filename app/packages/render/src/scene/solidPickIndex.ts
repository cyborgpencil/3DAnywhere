import { BufferAttribute, BufferGeometry } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { WorldMeshFaceGroup, WorldSolidMeshData } from './worldSolids';

/** Per-tessellation pick data, built on the first pick and cached by `mesh` identity. */
export type SolidPickIndex = {
  /** BVH over the body's triangles (`indirect`, so hit `faceIndex` is the original triangle). */
  readonly bvh: MeshBVH;
  /** Face groups sorted by first triangle, for a binary search from triangle to face id. */
  readonly faceGroups: readonly WorldMeshFaceGroup[];
  /** B-rep vertices: unique end points of the edge polylines, xyz in mm. */
  readonly verticesMm: Float32Array;
};

const cache = new WeakMap<WorldSolidMeshData, SolidPickIndex>();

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

/** Builds (once per tessellation) the BVH and vertex list used by picking. */
export function solidPickIndex(mesh: WorldSolidMeshData): SolidPickIndex {
  const cached = cache.get(mesh);
  if (cached) return cached;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(mesh.positionsMm, 3));
  geometry.setIndex(new BufferAttribute(mesh.indices, 1));
  const index: SolidPickIndex = {
    bvh: new MeshBVH(geometry, { indirect: true }),
    faceGroups: [...(mesh.faceGroups ?? [])].sort((a, b) => a.start - b.start),
    verticesMm: brepVerticesFromEdges(mesh),
  };
  cache.set(mesh, index);
  return index;
}
