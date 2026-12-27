import {
  is3DSketch,
  type CameraState,
  type NodeId,
  type ProjectDocument,
  type SketchNode,
  type Vec3Mm,
} from '@3da/core';
import type { BoundingBoxMm, RebuildResult } from '@3da/kernel';
import { collectComponentAnd2DSketchIds } from '../draw/drawSketchQuery';
import { isNodeShown } from '../../../features/3d-view/src/outliner';
import type { BridgeSketchOption } from '../../../features/bridge-tool/src/index';
import type { BodyMeshView } from '../model/rebuildController';
import { resolvePlaneNodeFrame } from '../sketchProjection';
import { getLoadedWorldView } from '../world/worldViewLoader';
import { getLoadedBridgeMeshChecker, type BridgePointInMeshFn } from './bridgeMeshCheckLoader';
import { detectSketchProfiles } from '@3da/sketch';

const BRIDGE_SURFACE_TOL_MM = 0.15;

export type ResolvedBridgeNode = {
  readonly sketchId: NodeId;
  readonly pointId: NodeId;
  readonly label: string;
  readonly worldMm: Vec3Mm;
  readonly ownerBodyId: NodeId | null;
  readonly ownerBodyIds: readonly NodeId[];
};

function isPreviewBodyMesh(mesh: BodyMeshView): boolean {
  return mesh.handleId.startsWith('preview-') || (mesh.featureId?.startsWith('preview-') ?? false);
}

function inExpandedBox(point: Vec3Mm, box: BoundingBoxMm, tol = BRIDGE_SURFACE_TOL_MM): boolean {
  return (
    point.x >= box.min.x - tol &&
    point.x <= box.max.x + tol &&
    point.y >= box.min.y - tol &&
    point.y <= box.max.y + tol &&
    point.z >= box.min.z - tol &&
    point.z <= box.max.z + tol
  );
}

function directFaceOwnerBodyId(
  doc: ProjectDocument,
  planeId: NodeId,
  lastRebuild: RebuildResult | null,
  excludeFeatureId?: NodeId | null,
): NodeId | null {
  const plane = doc.nodes[planeId];
  if (plane?.kind !== 'plane' || plane.source.kind !== 'face') return null;
  const faceRef = plane.source;
  if (faceRef.featureId === excludeFeatureId) return null;
  const matched = lastRebuild?.shapes.find(
    (s) =>
      s.featureId !== excludeFeatureId &&
      s.faces?.some((f) => f.sourceFeatureId === faceRef.featureId && f.role === faceRef.role),
  );
  return matched?.featureId ?? faceRef.featureId;
}

function resolvePointOwnerBodyIds(args: {
  readonly doc: ProjectDocument;
  readonly sketch: SketchNode;
  readonly worldMm: Vec3Mm;
  readonly lastRebuild: RebuildResult | null;
  readonly meshes: readonly BodyMeshView[];
  readonly excludeFeatureId?: NodeId | null | undefined;
  readonly pointInMesh?: BridgePointInMeshFn | null | undefined;
}): NodeId[] {
  const { doc, sketch, worldMm, lastRebuild, meshes, excludeFeatureId } = args;
  const pointInMesh =
    args.pointInMesh !== undefined ? args.pointInMesh : getLoadedBridgeMeshChecker();
  const realMeshes = meshes.filter(
    (m) => !isPreviewBodyMesh(m) && (m.featureId ?? m.handleId) !== excludeFeatureId,
  );
  if (realMeshes.length > 0 && pointInMesh) {
    const hits: NodeId[] = [];
    for (const entry of realMeshes) {
      if (!inExpandedBox(worldMm, entry.mesh.boundingBoxMm, BRIDGE_SURFACE_TOL_MM)) continue;
      const onBody = pointInMesh(
        worldMm,
        {
          positions: entry.mesh.positionsMm,
          indices: entry.mesh.indices,
          normals: entry.mesh.normals,
        },
        BRIDGE_SURFACE_TOL_MM,
      );
      if (!onBody) continue;
      const bodyId = entry.featureId ?? entry.handleId;
      if (!hits.includes(bodyId)) hits.push(bodyId);
    }
    return hits;
  }
  if (realMeshes.length === 0) {
    const shapes = (lastRebuild?.shapes ?? []).filter(
      (s) => (s.featureId ?? s.handleId) !== excludeFeatureId,
    );
    if (shapes.length > 0) {
      const boxHits: NodeId[] = [];
      for (const s of shapes) {
        if (!inExpandedBox(worldMm, s.boundingBoxMm, BRIDGE_SURFACE_TOL_MM)) continue;
        const bodyId = s.featureId ?? s.handleId;
        if (!boxHits.includes(bodyId)) boxHits.push(bodyId);
      }
      if (boxHits.length > 0) return boxHits;
    }
  }
  const directFace = directFaceOwnerBodyId(doc, sketch.planeId, lastRebuild, excludeFeatureId);
  return directFace ? [directFace] : [];
}

function collectSketchNodes(
  doc: ProjectDocument,
  lastRebuild: RebuildResult | null,
  options?: {
    readonly meshes?: readonly BodyMeshView[] | undefined;
    readonly visibleOnly?: boolean | undefined;
    readonly excludeFeatureId?: NodeId | null | undefined;
    readonly pointInMesh?: BridgePointInMeshFn | null | undefined;
  },
): ResolvedBridgeNode[] {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  const meshes = options?.meshes ?? [];
  const visibleOnly = options?.visibleOnly ?? true;
  const excludeFeatureId = options?.excludeFeatureId ?? null;
  const pointInMesh = options?.pointInMesh;
  const out: ResolvedBridgeNode[] = [];
  for (const childId of collectComponentAnd2DSketchIds(doc)) {
    const node = doc.nodes[childId];
    if (node?.kind !== 'sketch') continue;
    if (visibleOnly && !isNodeShown(doc, node.id)) continue;
    const is3d = is3DSketch(node);
    const frame = is3d ? null : resolvePlaneNodeFrame(doc, node.planeId, lastRebuild);
    let idx = 0;
    for (const ent of Object.values(node.entities)) {
      if (ent.kind !== 'point' || ent.reference) continue;
      idx += 1;
      const worldMm: Vec3Mm =
        is3d || !frame
          ? { x: ent.xMm, y: ent.yMm, z: ent.zMm ?? 0 }
          : {
              x: frame.origin.x + frame.xAxis.x * ent.xMm + frame.yAxis.x * ent.yMm,
              y: frame.origin.y + frame.xAxis.y * ent.xMm + frame.yAxis.y * ent.yMm,
              z: frame.origin.z + frame.xAxis.z * ent.xMm + frame.yAxis.z * ent.yMm,
            };
      const ownerBodyIds = resolvePointOwnerBodyIds({
        doc,
        sketch: node,
        worldMm,
        lastRebuild,
        meshes,
        excludeFeatureId,
        pointInMesh,
      });
      out.push({
        sketchId: node.id,
        pointId: ent.id,
        label: `${node.name} · Pt ${String(idx)}`,
        worldMm,
        ownerBodyId: ownerBodyIds[0] ?? null,
        ownerBodyIds,
      });
    }
  }
  return out;
}

/** Collects every visible user/sketch point in the active component (`G9`, `G10`, `G20`). */
export function collectVisibleBridgeNodes(
  doc: ProjectDocument,
  lastRebuild: RebuildResult | null,
  meshes?: readonly BodyMeshView[],
  excludeFeatureId?: NodeId | null,
  pointInMesh?: BridgePointInMeshFn | null,
): ResolvedBridgeNode[] {
  return collectSketchNodes(doc, lastRebuild, {
    meshes,
    visibleOnly: true,
    excludeFeatureId,
    pointInMesh,
  });
}

/** Collects all existing user/sketch points regardless of sketch visibility (for editing). */
export function collectAllBridgeNodes(
  doc: ProjectDocument,
  lastRebuild: RebuildResult | null,
  meshes?: readonly BodyMeshView[],
  excludeFeatureId?: NodeId | null,
  pointInMesh?: BridgePointInMeshFn | null,
): ResolvedBridgeNode[] {
  return collectSketchNodes(doc, lastRebuild, {
    meshes,
    visibleOnly: false,
    excludeFeatureId,
    pointInMesh,
  });
}

/** Picks the closest visible sketch point under `pointPx` (sketch points only, `G9`). */
export function pickBridgeSketchNodeAt(
  nodes: readonly ResolvedBridgeNode[],
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
  pointPx: { readonly x: number; readonly y: number },
  isTouch = false,
): ResolvedBridgeNode | null {
  const worldView = getLoadedWorldView();
  if (!worldView || viewport.width <= 0 || viewport.height <= 0) return null;
  let bestDist = isTouch ? 26 : 16;
  let best: ResolvedBridgeNode | null = null;
  for (const node of nodes) {
    const scr = worldView.projectWorldToScreen(node.worldMm, camera, viewport);
    if (!scr.visible) continue;
    const d = Math.hypot(pointPx.x - scr.x, pointPx.y - scr.y);
    if (d <= bestDist) {
      bestDist = d;
      best = node;
    }
  }
  return best;
}

/** Lists component and 2D-folder sketches containing a closed loop for custom Bridge profiles (`G6`). */
export function collectClosedBridgeSketches(doc: ProjectDocument): BridgeSketchOption[] {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  const out: BridgeSketchOption[] = [];
  const seen = new Set<NodeId>();
  for (const id of collectComponentAnd2DSketchIds(doc)) {
    if (seen.has(id)) continue;
    seen.add(id);
    const sk = doc.nodes[id];
    if (sk?.kind !== 'sketch') continue;
    if (detectSketchProfiles(sk).profiles.length > 0) {
      out.push({ id: sk.id, name: sk.name });
    }
  }
  return out;
}
