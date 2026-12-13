import { getSketchNode, type ProjectDocument, type Vec2Mm, type Vec3Mm } from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import { getActivePlaneFrame } from '../sketchProjection';

/** Synchronous AABB center over selected solid meshes (usable before async worldView chunk loads). */
export function computeSolidsAabbCenter(
  solids: readonly WorldSolidMesh[],
  selectedHandles: readonly string[],
): Vec3Mm | null {
  return computeSelectionCenterMm(
    solids,
    selectedHandles.map((handleId) => ({ kind: 'body', handleId })),
  );
}

/** Synchronous AABB center over whatever is selected (bodies, faces, edges, or vertices). */
export function computeSelectionCenterMm(
  solids: readonly WorldSolidMesh[],
  selected: readonly ModelSelectionRef[],
): Vec3Mm | null {
  if (selected.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  let count = 0;
  const expand = (x: number, y: number, z: number): void => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
    count += 1;
  };
  for (const item of selected) {
    const solid = solids.find((s) => s.handleId === item.handleId);
    if (item.kind === 'vertex' && item.pointMm) {
      expand(item.pointMm.x, item.pointMm.y, item.pointMm.z);
      continue;
    }
    if (!solid) continue;
    const pos = solid.mesh.positionsMm;
    if (item.kind === 'face' && item.faceId !== undefined && solid.mesh.faceGroups) {
      const fg = solid.mesh.faceGroups.find((g) => g.faceId === item.faceId);
      const idx = solid.mesh.indices;
      if (fg && idx.length > 0) {
        const end = Math.min(idx.length, (fg.start + fg.count) * 3);
        for (let k = Math.max(0, fg.start * 3); k < end; k += 1) {
          const vi = (idx[k] ?? 0) * 3;
          if (vi + 2 < pos.length) expand(pos[vi] ?? 0, pos[vi + 1] ?? 0, pos[vi + 2] ?? 0);
        }
        continue;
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
        const end = Math.min(Math.floor(ep.length / 3), eg.start + eg.count);
        for (let v = Math.max(0, eg.start); v < end; v += 1) {
          const vi = v * 3;
          expand(ep[vi] ?? 0, ep[vi + 1] ?? 0, ep[vi + 2] ?? 0);
        }
        continue;
      }
    }
    for (let i = 0; i + 2 < pos.length; i += 3) {
      expand(pos[i] ?? 0, pos[i + 1] ?? 0, pos[i + 2] ?? 0);
    }
  }
  if (count === 0) return null;
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, z: (minZ + maxZ) / 2 };
}

/** Resolves Part solid refs for Move from canvas selection or Outliner/Features selection. */
export function resolveMoveSolidRefs(
  doc: ProjectDocument,
  solids: readonly WorldSolidMesh[],
  selectedSolids: readonly ModelSelectionRef[],
  outlinerNodeId: string | null | undefined,
  timelineFeatureId: string | null | undefined,
): ModelSelectionRef[] {
  const fromSelected = Array.from(
    new Set(
      selectedSolids
        .map((item) => item.handleId)
        .filter((id) => solids.some((s) => s.handleId === id)),
    ),
  );
  if (fromSelected.length > 0) {
    return fromSelected.map((handleId) => ({ kind: 'body', handleId }));
  }
  if (outlinerNodeId) {
    const node = doc.nodes[outlinerNodeId];
    if (node?.kind === 'body') {
      const byBody = solids.filter((s) => s.bodyId === outlinerNodeId);
      if (byBody.length > 0) return byBody.map((s) => ({ kind: 'body', handleId: s.handleId }));
      if (node.sourceFeatureId) {
        const bySrc = solids.filter((s) => s.featureId === node.sourceFeatureId);
        if (bySrc.length > 0) return bySrc.map((s) => ({ kind: 'body', handleId: s.handleId }));
      }
    }
  }
  if (timelineFeatureId) {
    const byFeat = solids.filter((s) => s.featureId === timelineFeatureId);
    if (byFeat.length > 0) return byFeat.map((s) => ({ kind: 'body', handleId: s.handleId }));
  }
  return [];
}

/** Computes plane + world pivot for the active sketch's selected entities (or sketch origin). */
export function computeSketchMovePivot(
  doc: ProjectDocument,
  entityIds: readonly string[] | null,
): { readonly planePivotMm: Vec2Mm; readonly worldPivotMm: Vec3Mm } | null {
  if (doc.activeSketchId === null) return null;
  const sketch = getSketchNode(doc, doc.activeSketchId);
  if (!sketch) return null;
  const ptIds = new Set<string>();
  for (const id of entityIds ?? []) {
    const ent = sketch.entities[id];
    if (!ent) continue;
    if (ent.kind === 'point') ptIds.add(ent.id);
    else if (ent.kind === 'line') {
      ptIds.add(ent.startPointId);
      ptIds.add(ent.endPointId);
    } else if (ent.kind === 'circle' || ent.kind === 'ellipse') {
      ptIds.add(ent.centerPointId);
    } else if (ent.kind === 'arc') {
      ptIds.add(ent.startPointId);
      ptIds.add(ent.endPointId);
    } else {
      for (const cid of ent.controlPointIds) ptIds.add(cid);
    }
  }
  let sumX = 0;
  let sumY = 0;
  let count = 0;
  for (const ptId of ptIds) {
    const pt = sketch.entities[ptId];
    if (pt?.kind === 'point') {
      sumX += pt.xMm;
      sumY += pt.yMm;
      count += 1;
    }
  }
  const planePivotMm = count > 0 ? { x: sumX / count, y: sumY / count } : { x: 0, y: 0 };
  const frame = getActivePlaneFrame(doc);
  const worldPivotMm: Vec3Mm = {
    x: frame.origin.x + frame.xAxis.x * planePivotMm.x + frame.yAxis.x * planePivotMm.y,
    y: frame.origin.y + frame.xAxis.y * planePivotMm.x + frame.yAxis.y * planePivotMm.y,
    z: frame.origin.z + frame.xAxis.z * planePivotMm.x + frame.yAxis.z * planePivotMm.y,
  };
  return { planePivotMm, worldPivotMm };
}
