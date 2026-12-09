import type { CameraState, NodeId, ProjectDocument, Vec3Mm } from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import { isNodeShown } from '../../../features/3d-view/src/outliner';
import type { BridgeSketchOption } from '../../../features/bridge-tool/src/index';
import { resolvePlaneNodeFrame } from '../sketchProjection';
import { getLoadedWorldView } from '../world/worldViewLoader';
import { detectSketchProfiles } from '@3da/sketch';

export type ResolvedBridgeNode = {
  readonly sketchId: NodeId;
  readonly pointId: NodeId;
  readonly label: string;
  readonly worldMm: Vec3Mm;
  readonly ownerBodyId: NodeId | null;
};

function sketchOwnerBodyId(
  doc: ProjectDocument,
  planeId: NodeId,
  lastRebuild: RebuildResult | null,
): NodeId | null {
  const plane = doc.nodes[planeId];
  if (plane?.kind !== 'plane') return null;
  const faceRef =
    plane.source.kind === 'face'
      ? plane.source
      : plane.source.kind === 'offset' || plane.source.kind === 'angle'
        ? plane.source.face
        : undefined;
  if (!faceRef) return null;
  const matched = lastRebuild?.shapes.find((s) =>
    s.faces?.some((f) => f.sourceFeatureId === faceRef.featureId && f.role === faceRef.role),
  );
  return matched?.featureId ?? faceRef.featureId;
}

/** Collects every visible user/sketch point in the active component (`G9`, `G10`, `G20`). */
export function collectVisibleBridgeNodes(
  doc: ProjectDocument,
  lastRebuild: RebuildResult | null,
): ResolvedBridgeNode[] {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  const out: ResolvedBridgeNode[] = [];
  for (const childId of comp.childIds) {
    const node = doc.nodes[childId];
    if (node?.kind !== 'sketch' || !isNodeShown(doc, node.id)) continue;
    const frame = resolvePlaneNodeFrame(doc, node.planeId, lastRebuild);
    const ownerBodyId = sketchOwnerBodyId(doc, node.planeId, lastRebuild);
    let idx = 0;
    for (const ent of Object.values(node.entities)) {
      if (ent.kind !== 'point' || ent.reference) continue;
      idx += 1;
      out.push({
        sketchId: node.id,
        pointId: ent.id,
        label: `${node.name} · Pt ${String(idx)}`,
        worldMm: {
          x: frame.origin.x + frame.xAxis.x * ent.xMm + frame.yAxis.x * ent.yMm,
          y: frame.origin.y + frame.xAxis.y * ent.xMm + frame.yAxis.y * ent.yMm,
          z: frame.origin.z + frame.xAxis.z * ent.xMm + frame.yAxis.z * ent.yMm,
        },
        ownerBodyId,
      });
    }
  }
  return out;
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

/** Lists component sketches containing a closed loop for custom Bridge profiles (`G6`). */
export function collectClosedBridgeSketches(doc: ProjectDocument): BridgeSketchOption[] {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  const out: BridgeSketchOption[] = [];
  for (const id of comp.childIds) {
    const sk = doc.nodes[id];
    if (sk?.kind !== 'sketch') continue;
    if (detectSketchProfiles(sk).profiles.length > 0) {
      out.push({ id: sk.id, name: sk.name });
    }
  }
  return out;
}
