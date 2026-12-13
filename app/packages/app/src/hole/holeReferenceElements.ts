import type { CameraState, NodeId, ProjectDocument, Vec3Mm } from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import {
  face2DToWorldPoint,
  formatFriendlyEdgeName,
  formatFriendlyVertexName,
  type HoleFacePlane,
} from '../../../features/hole/src/index';
import { resolveFacePlane } from '../../../features/sketch-on-face/src/index';
import type { BodyMeshView } from '../model/rebuildController';
import { resolvePlaneNodeFrame } from '../sketchProjection';
import type { WorldViewModule } from '../world/worldViewLoader';
import { findFeatureName } from './holeFaceResolve';

const VERTEX_PICK_PX = 14;
const EDGE_PICK_PX = 12;

export function segDist2D(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function bodyBoundsCenter(mesh: BodyMeshView['mesh']): Vec3Mm {
  const pos = mesh.positionsMm;
  if (pos.length < 3) return { x: 0, y: 0, z: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i + 2 < pos.length; i += 3) {
    const x = pos[i] ?? 0;
    const y = pos[i + 1] ?? 0;
    const z = pos[i + 2] ?? 0;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  return {
    x: (minX + maxX) * 0.5,
    y: (minY + maxY) * 0.5,
    z: (minZ + maxZ) * 0.5,
  };
}

export function pickExistingHoleCenter(
  doc: ProjectDocument,
  lastRebuild: RebuildResult | null,
  worldView: WorldViewModule,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
  pointPx: { readonly x: number; readonly y: number },
): { readonly id: string; readonly label: string; readonly worldMm: Vec3Mm } | null {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return null;
  let bestDist = VERTEX_PICK_PX + 2;
  let best: { readonly id: string; readonly label: string; readonly worldMm: Vec3Mm } | null = null;
  for (const feature of comp.features) {
    if (feature.suppressed || feature.kind !== 'hole') continue;
    const plane = resolveFacePlane(doc, lastRebuild, feature.face) ?? feature.facePlane ?? null;
    if (!plane) continue;
    feature.pointsMm.forEach((pt, idx) => {
      const worldMm = face2DToWorldPoint(plane, pt);
      const scr = worldView.projectWorldToScreen(worldMm, camera, viewport);
      if (!scr.visible) return;
      const d = Math.hypot(pointPx.x - scr.x, pointPx.y - scr.y);
      if (d <= bestDist) {
        bestDist = d;
        const suffix = feature.pointsMm.length > 1 ? ` · pt ${String(idx + 1)}` : '';
        best = {
          id: `${feature.id}:c${String(idx)}`,
          label: `${feature.name} center${suffix}`,
          worldMm,
        };
      }
    });
  }
  return best;
}

export function pickVertexOrSketchNode(
  doc: ProjectDocument,
  lastRebuild: RebuildResult | null,
  meshes: readonly BodyMeshView[],
  worldView: WorldViewModule,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
  pointPx: { readonly x: number; readonly y: number },
  facePlane: HoleFacePlane | null,
): { readonly id: string; readonly label: string; readonly worldMm: Vec3Mm } | null {
  let bestDist = VERTEX_PICK_PX;
  let best: { readonly id: string; readonly label: string; readonly worldMm: Vec3Mm } | null = null;

  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'sketch' || !node.visible) continue;
    const frame = resolvePlaneNodeFrame(doc, node.planeId, lastRebuild);
    let idx = 0;
    for (const entity of Object.values(node.entities)) {
      if (entity.kind !== 'point') continue;
      idx += 1;
      const worldMm: Vec3Mm = {
        x: frame.origin.x + frame.xAxis.x * entity.xMm + frame.yAxis.x * entity.yMm,
        y: frame.origin.y + frame.xAxis.y * entity.xMm + frame.yAxis.y * entity.yMm,
        z: frame.origin.z + frame.xAxis.z * entity.xMm + frame.yAxis.z * entity.yMm,
      };
      const scr = worldView.projectWorldToScreen(worldMm, camera, viewport);
      if (!scr.visible) continue;
      const d = Math.hypot(pointPx.x - scr.x, pointPx.y - scr.y);
      if (d <= bestDist) {
        bestDist = d;
        best = {
          id: `${node.id}:${entity.id}`,
          label: `${node.name} · Node ${String(idx)}`,
          worldMm,
        };
      }
    }
  }

  for (const body of meshes) {
    const pos = body.mesh.edgePositionsMm;
    if (!pos) continue;
    let vIdx = 0;
    for (let i = 0; i + 2 < pos.length; i += 3) {
      vIdx += 1;
      const worldMm: Vec3Mm = {
        x: pos[i] ?? 0,
        y: pos[i + 1] ?? 0,
        z: pos[i + 2] ?? 0,
      };
      const scr = worldView.projectWorldToScreen(worldMm, camera, viewport);
      if (!scr.visible) continue;
      const d = Math.hypot(pointPx.x - scr.x, pointPx.y - scr.y);
      if (d <= bestDist) {
        bestDist = d;
        const owner = body.featureId
          ? (findFeatureName(doc, body.featureId) ?? undefined)
          : undefined;
        best = {
          id: `${body.handleId}:v${String(vIdx)}`,
          label: formatFriendlyVertexName(worldMm, facePlane, owner),
          worldMm,
        };
      }
    }
  }
  return best;
}

export function pickBodyEdgeSegment(
  doc: ProjectDocument,
  meshes: readonly BodyMeshView[],
  worldView: WorldViewModule,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
  pointPx: { readonly x: number; readonly y: number },
  facePlane: HoleFacePlane | null,
): {
  readonly id: string;
  readonly label: string;
  readonly featureId: NodeId | null;
  readonly startWorldMm: Vec3Mm;
  readonly endWorldMm: Vec3Mm;
} | null {
  let bestDist = EDGE_PICK_PX;
  let best: {
    readonly id: string;
    readonly label: string;
    readonly featureId: NodeId | null;
    readonly startWorldMm: Vec3Mm;
    readonly endWorldMm: Vec3Mm;
  } | null = null;
  for (const body of meshes) {
    const pos = body.mesh.edgePositionsMm;
    const groups = body.mesh.edgeGroups;
    if (!pos || !groups) continue;
    const owner = body.featureId ? (findFeatureName(doc, body.featureId) ?? undefined) : undefined;
    for (const group of groups) {
      for (let i = 0; i + 1 < group.count; i += 2) {
        const i0 = (group.start + i) * 3;
        const a: Vec3Mm = { x: pos[i0] ?? 0, y: pos[i0 + 1] ?? 0, z: pos[i0 + 2] ?? 0 };
        const b: Vec3Mm = { x: pos[i0 + 3] ?? 0, y: pos[i0 + 4] ?? 0, z: pos[i0 + 5] ?? 0 };
        const sa = worldView.projectWorldToScreen(a, camera, viewport);
        const sb = worldView.projectWorldToScreen(b, camera, viewport);
        if (!sa.visible || !sb.visible) continue;
        const dist = segDist2D(pointPx.x, pointPx.y, sa.x, sa.y, sb.x, sb.y);
        if (dist <= bestDist) {
          bestDist = dist;
          best = {
            id: `${body.handleId}:e${String(group.edgeId)}`,
            label: formatFriendlyEdgeName(a, b, facePlane, owner),
            featureId: body.featureId,
            startWorldMm: a,
            endWorldMm: b,
          };
        }
      }
    }
  }
  return best;
}
