import type { Vec3Mm } from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '../scene/worldSolids';

type AabbAcc = {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  count: number;
};

function addPointToBounds(acc: AabbAcc, x: number, y: number, z: number): void {
  if (x < acc.minX) acc.minX = x;
  if (y < acc.minY) acc.minY = y;
  if (z < acc.minZ) acc.minZ = z;
  if (x > acc.maxX) acc.maxX = x;
  if (y > acc.maxY) acc.maxY = y;
  if (z > acc.maxZ) acc.maxZ = z;
  acc.count += 1;
}

function accumulateSolidSelection(
  acc: AabbAcc,
  solid: WorldSolidMesh,
  item: ModelSelectionRef,
): void {
  const pos = solid.mesh.positionsMm;
  if (item.kind === 'vertex' && item.pointMm) {
    addPointToBounds(acc, item.pointMm.x, item.pointMm.y, item.pointMm.z);
    return;
  }
  if (item.kind === 'face' && item.faceId !== undefined && solid.mesh.faceGroups) {
    const fg = solid.mesh.faceGroups.find((g) => g.faceId === item.faceId);
    const idx = solid.mesh.indices;
    if (fg && idx.length > 0) {
      const startIdx = Math.max(0, fg.start * 3);
      const endIdx = Math.min(idx.length, (fg.start + fg.count) * 3);
      for (let k = startIdx; k < endIdx; k += 1) {
        const vi = (idx[k] ?? 0) * 3;
        if (vi + 2 < pos.length) {
          addPointToBounds(acc, pos[vi] ?? 0, pos[vi + 1] ?? 0, pos[vi + 2] ?? 0);
        }
      }
      return;
    }
  }
  if (
    item.kind === 'edge' &&
    item.edgeId !== undefined &&
    solid.mesh.edgeGroups &&
    solid.mesh.edgePositionsMm
  ) {
    const eg = solid.mesh.edgeGroups.find((g) => g.edgeId === item.edgeId);
    const ep = solid.mesh.edgePositionsMm;
    if (eg && ep.length >= 3) {
      const startV = Math.max(0, eg.start);
      const endV = Math.min(Math.floor(ep.length / 3), eg.start + eg.count);
      for (let v = startV; v < endV; v += 1) {
        const vi = v * 3;
        addPointToBounds(acc, ep[vi] ?? 0, ep[vi + 1] ?? 0, ep[vi + 2] ?? 0);
      }
      return;
    }
  }
  for (let i = 0; i + 2 < pos.length; i += 3) {
    addPointToBounds(acc, pos[i] ?? 0, pos[i + 1] ?? 0, pos[i + 2] ?? 0);
  }
}

/** World AABB center of the active selection (bodies, faces, edges, or vertices), or null if empty. */
export function computeSelectionPivot(
  solids: readonly WorldSolidMesh[],
  selected: readonly ModelSelectionRef[],
): Vec3Mm | null {
  const acc: AabbAcc = {
    minX: Infinity,
    minY: Infinity,
    minZ: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
    maxZ: -Infinity,
    count: 0,
  };
  for (const item of selected) {
    const solid = solids.find((s) => s.handleId === item.handleId);
    if (solid) {
      accumulateSolidSelection(acc, solid, item);
    } else if (item.kind === 'vertex' && item.pointMm) {
      addPointToBounds(acc, item.pointMm.x, item.pointMm.y, item.pointMm.z);
    }
  }
  if (acc.count === 0) return null;
  return {
    x: (acc.minX + acc.maxX) / 2,
    y: (acc.minY + acc.maxY) / 2,
    z: (acc.minZ + acc.maxZ) / 2,
  };
}
