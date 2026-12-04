import type { NodeId, Vec3 } from '@3da/core';
import { planesMatch } from './planeMath';
import type { FacePlane, PickedSolidMesh } from './types';

export type WorldBoundarySegment = {
  readonly a: Vec3;
  readonly b: Vec3;
};

function quantKey(p: Vec3): string {
  return `${String(Math.round(p.x * 1000))}:${String(Math.round(p.y * 1000))}:${String(Math.round(p.z * 1000))}`;
}

function readVertex(positionsMm: Float32Array, index: number): Vec3 {
  const base = index * 3;
  return {
    x: positionsMm[base] ?? 0,
    y: positionsMm[base + 1] ?? 0,
    z: positionsMm[base + 2] ?? 0,
  };
}

function triangleRange(
  mesh: PickedSolidMesh['mesh'],
  group: { readonly start: number; readonly count: number },
): { readonly triStart: number; readonly triCount: number } {
  const totalTris = Math.floor(mesh.indices.length / 3);
  const groups = mesh.faceGroups ?? [];
  const maxEnd = groups.reduce((acc, g) => Math.max(acc, g.start + g.count), 0);
  if (maxEnd > totalTris) {
    return { triStart: Math.floor(group.start / 3), triCount: Math.floor(group.count / 3) };
  }
  return { triStart: group.start, triCount: group.count };
}

/** Extracts boundary edges (edges used by exactly one triangle) of a solid face in world coords. */
export function extractFaceBoundarySegments(
  solid: PickedSolidMesh,
  faceId: number,
): WorldBoundarySegment[] {
  const group = solid.mesh.faceGroups?.find((g) => g.faceId === faceId);
  if (!group) return [];
  const { triStart, triCount } = triangleRange(solid.mesh, group);
  const { positionsMm, indices } = solid.mesh;
  const maxTri = Math.min(Math.floor(indices.length / 3), triStart + triCount);
  const counts = new Map<string, { count: number; a: Vec3; b: Vec3 }>();

  for (let t = Math.max(0, triStart); t < maxTri; t += 1) {
    const ia = indices[t * 3];
    const ib = indices[t * 3 + 1];
    const ic = indices[t * 3 + 2];
    if (ia === undefined || ib === undefined || ic === undefined) continue;
    const verts = [
      readVertex(positionsMm, ia),
      readVertex(positionsMm, ib),
      readVertex(positionsMm, ic),
    ] as const;
    for (let e = 0; e < 3; e += 1) {
      const va = verts[e];
      const vb = verts[(e + 1) % 3];
      if (!va || !vb) continue;
      const ka = quantKey(va);
      const kb = quantKey(vb);
      if (ka === kb) continue;
      const key = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, { count: 1, a: va, b: vb });
      }
    }
  }

  const out: WorldBoundarySegment[] = [];
  for (const entry of counts.values()) {
    if (entry.count === 1) {
      out.push({ a: entry.a, b: entry.b });
    }
  }
  return out;
}

/** Finds the solid and faceId whose planar face matches the source feature's resolved plane. */
export function findFaceIdForPlane(
  solids: readonly PickedSolidMesh[],
  targetFeatureId: NodeId,
  plane: FacePlane,
): { readonly solid: PickedSolidMesh; readonly faceId: number } | null {
  const ordered = [
    ...solids.filter((s) => s.featureId === targetFeatureId),
    ...solids.filter((s) => s.featureId !== targetFeatureId),
  ];
  for (const solid of ordered) {
    for (const group of solid.mesh.faceGroups ?? []) {
      if (group.planar === true && group.plane && planesMatch(group.plane, plane)) {
        return { solid, faceId: group.faceId };
      }
    }
  }
  return null;
}
