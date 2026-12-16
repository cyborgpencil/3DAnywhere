import type { ImportedMesh } from '../stl/stlCodec';

export type MeshBounds = {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
};

const INTERLOCK_OVERLAP_MM = 0.25;

/** Computes the axis-aligned bounding box of a flat float position buffer. */
export function computeMeshBounds(pos: Float32Array): MeshBounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i + 2 < pos.length; i += 3) {
    const x = pos[i] ?? 0;
    const y = pos[i + 1] ?? 0;
    const z = pos[i + 2] ?? 0;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0 };
  }
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

function centerInside(inner: MeshBounds, outer: MeshBounds): boolean {
  const cx = (inner.minX + inner.maxX) * 0.5;
  const cy = (inner.minY + inner.maxY) * 0.5;
  const cz = (inner.minZ + inner.maxZ) * 0.5;
  return (
    cx >= outer.minX - INTERLOCK_OVERLAP_MM &&
    cx <= outer.maxX + INTERLOCK_OVERLAP_MM &&
    cy >= outer.minY - INTERLOCK_OVERLAP_MM &&
    cy <= outer.maxY + INTERLOCK_OVERLAP_MM &&
    cz >= outer.minZ - INTERLOCK_OVERLAP_MM &&
    cz <= outer.maxZ + INTERLOCK_OVERLAP_MM
  );
}

function boxesInterlock(a: MeshBounds, b: MeshBounds): boolean {
  const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
  const oy = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
  const oz = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
  return (
    ox > INTERLOCK_OVERLAP_MM &&
    oy > INTERLOCK_OVERLAP_MM &&
    oz > INTERLOCK_OVERLAP_MM &&
    (centerInside(a, b) || centerInside(b, a))
  );
}

/** Groups indices of multi-body print-in-place assemblies whose 3D bounds interlock. */
export function findInterlockingMeshGroups(meshes: readonly ImportedMesh[]): number[][] {
  const count = meshes.length;
  const bounds = meshes.map((m) => computeMeshBounds(m.positionsMm));
  const visited = new Uint8Array(count);
  const groups: number[][] = [];

  for (let start = 0; start < count; start += 1) {
    if (visited[start]) continue;
    visited[start] = 1;
    const queue = [start];
    const component: number[] = [];
    while (queue.length > 0) {
      const cur = queue.shift();
      if (cur === undefined) break;
      component.push(cur);
      const curBounds = bounds[cur];
      if (!curBounds) continue;
      for (let other = 0; other < count; other += 1) {
        if (visited[other]) continue;
        const otherBounds = bounds[other];
        if (otherBounds && boxesInterlock(curBounds, otherBounds)) {
          visited[other] = 1;
          queue.push(other);
        }
      }
    }
    component.sort((a, b) => a - b);
    groups.push(component);
  }
  return groups;
}

/** Concatenates member meshes into one combined mesh for unified orientation scoring. */
export function combineGroupMesh(meshes: readonly ImportedMesh[]): ImportedMesh {
  let totalPos = 0;
  let totalIdx = 0;
  for (const m of meshes) {
    totalPos += m.positionsMm.length;
    totalIdx += m.indices.length;
  }
  const positionsMm = new Float32Array(totalPos);
  const indices = new Uint32Array(totalIdx);
  let posOffset = 0;
  let idxOffset = 0;
  let vertexBase = 0;
  for (const m of meshes) {
    positionsMm.set(m.positionsMm, posOffset);
    for (let i = 0; i < m.indices.length; i += 1) {
      indices[idxOffset + i] = (m.indices[i] ?? 0) + vertexBase;
    }
    posOffset += m.positionsMm.length;
    idxOffset += m.indices.length;
    vertexBase += Math.floor(m.positionsMm.length / 3);
  }
  return {
    positionsMm,
    indices,
    triangleCount: Math.floor(totalIdx / 3),
    unitsAssumed: 'mm',
  };
}
