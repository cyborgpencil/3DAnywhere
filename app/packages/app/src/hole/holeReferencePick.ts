import type { CameraState, FacePlaneSource, NodeId, ProjectDocument, Vec3Mm } from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { WorldSolidMesh } from '@3da/render';
import {
  applyHoleSpacingPattern,
  computeEdgeTangent2d,
  computePointFromHoleReference,
  computeSensibleHoleOffsetMm,
  inferEdgeNormalSign,
  type HoleDraft,
  type HoleFacePlane,
  type HoleReferenceSpec,
} from '../../../features/hole/src/index';
import {
  collectHistoryTaggedFaces,
  formatFaceRoleLabel,
} from '../../../features/sketch-on-face/src/index';
import { pickPlanarFaceReference } from './holeFaceReferencePick';
import { pickSolidElementAt } from '../model/pickFaceAdapter';
import type { BodyMeshView } from '../model/rebuildController';
import { resolvePlaneNodeFrame } from '../sketchProjection';
import type { WorldViewModule } from '../world/worldViewLoader';
import { findFeatureName, worldToFace2D } from './holeSessionHelpers';

const VERTEX_PICK_PX = 14;
const EDGE_PICK_PX = 12;

function segDist2D(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function bodyBoundsCenter(mesh: BodyMeshView['mesh']): Vec3Mm {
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

function pickVertexOrSketchNode(
  doc: ProjectDocument,
  lastRebuild: RebuildResult | null,
  meshes: readonly BodyMeshView[],
  worldView: WorldViewModule,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
  pointPx: { readonly x: number; readonly y: number },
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
        const owner = body.featureId ? (findFeatureName(doc, body.featureId) ?? 'Body') : 'Body';
        best = {
          id: `${body.handleId}:v${String(vIdx)}`,
          label: `Vertex (${owner})`,
          worldMm,
        };
      }
    }
  }
  return best;
}

function pickBodyEdgeSegment(
  doc: ProjectDocument,
  meshes: readonly BodyMeshView[],
  worldView: WorldViewModule,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
  pointPx: { readonly x: number; readonly y: number },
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
    const owner = body.featureId ? (findFeatureName(doc, body.featureId) ?? 'Body') : 'Body';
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
            label: `Edge ${String(group.edgeId)} (${owner})`,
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

function ensureFallbackFace(
  doc: ProjectDocument,
  lastRebuild: RebuildResult | null,
  meshes: readonly BodyMeshView[],
  current: HoleDraft,
  preferredFeatureId?: NodeId | null,
): {
  readonly face: FacePlaneSource;
  readonly targetBodyId: NodeId | null;
  readonly faceLabel: string;
  readonly facePlane: HoleFacePlane;
} | null {
  if (current.face && current.facePlane) {
    return {
      face: current.face,
      targetBodyId: current.targetBodyId,
      faceLabel: current.faceLabel,
      facePlane: current.facePlane,
    };
  }
  const body =
    (preferredFeatureId ? meshes.find((m) => m.featureId === preferredFeatureId) : undefined) ??
    meshes[0];
  if (!body) return null;
  const history = collectHistoryTaggedFaces(doc, lastRebuild, body.featureId);
  const top = history.find((f) => f.role === 'cap:end') ?? history[0];
  if (!top) return null;
  const featureName = findFeatureName(doc, top.featureId) ?? 'Feature';
  return {
    face: { kind: 'face', featureId: top.featureId, role: top.role },
    targetBodyId: body.featureId ?? top.featureId,
    faceLabel: formatFaceRoleLabel(top.role, featureName, top.plane),
    facePlane: top.plane,
  };
}

function buildAppliedRefPoints(
  draft: HoleDraft,
  computedPt: { readonly x: number; readonly y: number },
  targetIdx: number,
  tangentDir?: { readonly x: number; readonly y: number },
) {
  const count = draft.holeCount ?? 1;
  if (count >= 2) {
    return applyHoleSpacingPattern(
      computedPt,
      count,
      draft.holeSpacingMm ?? 15,
      tangentDir ?? { x: 1, y: 0 },
    );
  }
  if (draft.pointsMm.length === 0) return [computedPt];
  return draft.pointsMm.map((pt, i) => (i === targetIdx ? computedPt : pt));
}

/** Projects a 3D reference onto the hole face plane and updates/adds the active hole center. */
export function applyReferenceToHoleDraft(
  draft: HoleDraft,
  raw: {
    readonly kind: HoleReferenceSpec['kind'];
    readonly id: string;
    readonly label: string;
    readonly anchorWorldMm: Vec3Mm;
    readonly endWorldMm?: Vec3Mm | undefined;
  },
  selectedPointIndex: number | null,
  fallbackFace?: {
    readonly face: FacePlaneSource;
    readonly targetBodyId: NodeId | null;
    readonly faceLabel: string;
    readonly facePlane: HoleFacePlane;
  } | null,
): { readonly nextDraft: HoleDraft; readonly nextSelectedPointIndex: number } | null {
  const facePlane = draft.facePlane ?? fallbackFace?.facePlane ?? null;
  if (!facePlane) return null;
  const anchor2dMm = worldToFace2D(facePlane, raw.anchorWorldMm);
  const end2dMm = raw.endWorldMm ? worldToFace2D(facePlane, raw.endWorldMm) : undefined;
  const targetIdx =
    selectedPointIndex !== null && draft.pointsMm[selectedPointIndex]
      ? selectedPointIndex
      : draft.pointsMm.length > 0
        ? draft.pointsMm.length - 1
        : 0;
  const seedPoint2d = draft.pointsMm[targetIdx];
  const isLinear = (raw.kind === 'edge' || raw.kind === 'face') && Boolean(end2dMm);
  const tangentDir =
    isLinear && end2dMm ? computeEdgeTangent2d(anchor2dMm, end2dMm) : draft.spacingDirection2d;
  const spec: HoleReferenceSpec = {
    kind: raw.kind,
    id: raw.id,
    label: raw.label,
    anchorWorldMm: raw.anchorWorldMm,
    ...(raw.endWorldMm ? { endWorldMm: raw.endWorldMm } : {}),
    anchor2dMm,
    ...(end2dMm ? { end2dMm } : {}),
    ...(isLinear && end2dMm
      ? { normalSign: inferEdgeNormalSign(anchor2dMm, end2dMm, seedPoint2d) }
      : {}),
  };
  const defaultOffsetMm = computeSensibleHoleOffsetMm(draft.diameterMm, draft.faceSpanMm);
  const offsetMm =
    draft.referenceOffsetEdited === true
      ? (draft.referenceOffsetMm ?? defaultOffsetMm)
      : defaultOffsetMm;
  const offsetYMm = draft.referenceOffsetYMm ?? 0;
  const computedPt = computePointFromHoleReference(spec, offsetMm, offsetYMm, seedPoint2d);
  const count = draft.holeCount ?? 1;
  return {
    nextSelectedPointIndex: count >= 2 ? 0 : targetIdx,
    nextDraft: {
      ...draft,
      ...(draft.face === null && fallbackFace
        ? {
            face: fallbackFace.face,
            targetBodyId: fallbackFace.targetBodyId,
            faceLabel: fallbackFace.faceLabel,
            facePlane: fallbackFace.facePlane,
          }
        : {}),
      pointsMm: buildAppliedRefPoints(draft, computedPt, targetIdx, tangentDir),
      reference: spec,
      referencePicking: false,
      referenceOffsetMm: offsetMm,
      referenceOffsetYMm: offsetYMm,
      spacingDirection2d: tangentDir ?? draft.spacingDirection2d,
    },
  };
}

function pickBodyObjectReference(
  deps: {
    readonly doc: ProjectDocument;
    readonly lastRebuild: RebuildResult | null;
    readonly camera: CameraState;
    readonly viewport: { readonly width: number; readonly height: number };
    readonly meshes: readonly BodyMeshView[];
    readonly solids: readonly WorldSolidMesh[];
  },
  worldView: WorldViewModule,
  pointPx: { readonly x: number; readonly y: number },
  current: HoleDraft,
  selectedPointIndex: number | null,
) {
  const bodyHit = pickSolidElementAt(worldView, {
    camera: deps.camera,
    viewport: deps.viewport,
    point: pointPx,
    solids: deps.solids,
    filters: { body: true, face: false, edge: false },
  });
  if (!bodyHit) return null;
  const mesh = deps.meshes.find((m) => m.handleId === bodyHit.handleId);
  if (!mesh) return null;
  const face = ensureFallbackFace(deps.doc, deps.lastRebuild, deps.meshes, current, mesh.featureId);
  const label = mesh.featureId ? (findFeatureName(deps.doc, mesh.featureId) ?? 'Body') : 'Body';
  return applyReferenceToHoleDraft(
    current,
    {
      kind: 'object',
      id: bodyHit.handleId,
      label,
      anchorWorldMm: bodyBoundsCenter(mesh.mesh),
    },
    selectedPointIndex,
    face,
  );
}

/** Picks a canvas node/vertex, edge, or solid object as the Hole reference. */
export function pickCanvasHoleReference(
  deps: {
    readonly doc: ProjectDocument;
    readonly lastRebuild: RebuildResult | null;
    readonly camera: CameraState;
    readonly viewport: { readonly width: number; readonly height: number };
    readonly meshes: readonly BodyMeshView[];
    readonly solids: readonly WorldSolidMesh[];
  },
  worldView: WorldViewModule,
  pointPx: { readonly x: number; readonly y: number },
  current: HoleDraft,
  selectedPointIndex: number | null,
): { readonly nextDraft: HoleDraft; readonly nextSelectedPointIndex: number } | null {
  const nodeHit = pickVertexOrSketchNode(
    deps.doc,
    deps.lastRebuild,
    deps.meshes,
    worldView,
    deps.camera,
    deps.viewport,
    pointPx,
  );
  if (nodeHit) {
    const face = ensureFallbackFace(deps.doc, deps.lastRebuild, deps.meshes, current);
    return applyReferenceToHoleDraft(
      current,
      { kind: 'node', id: nodeHit.id, label: nodeHit.label, anchorWorldMm: nodeHit.worldMm },
      selectedPointIndex,
      face,
    );
  }
  const edgeHit = pickBodyEdgeSegment(
    deps.doc,
    deps.meshes,
    worldView,
    deps.camera,
    deps.viewport,
    pointPx,
  );
  if (edgeHit) {
    const face = ensureFallbackFace(
      deps.doc,
      deps.lastRebuild,
      deps.meshes,
      current,
      edgeHit.featureId,
    );
    return applyReferenceToHoleDraft(
      current,
      {
        kind: 'edge',
        id: edgeHit.id,
        label: edgeHit.label,
        anchorWorldMm: edgeHit.startWorldMm,
        endWorldMm: edgeHit.endWorldMm,
      },
      selectedPointIndex,
      face,
    );
  }
  const faceRefHit = pickPlanarFaceReference(
    deps,
    worldView,
    pointPx,
    current,
    selectedPointIndex,
    {
      findOwner: findFeatureName,
      ensureFace: ensureFallbackFace,
      applyRef: applyReferenceToHoleDraft,
    },
  );
  if (faceRefHit) return faceRefHit;
  return pickBodyObjectReference(deps, worldView, pointPx, current, selectedPointIndex);
}

/** Resolves any document node clicked in the Outliner into a Hole reference. */
export function resolveOutlinerHoleReference(
  doc: ProjectDocument,
  lastRebuild: RebuildResult | null,
  meshes: readonly BodyMeshView[],
  nodeId: NodeId,
  current: HoleDraft,
  selectedPointIndex: number | null,
): { readonly nextDraft: HoleDraft; readonly nextSelectedPointIndex: number } | null {
  const node = doc.nodes[nodeId];
  if (!node) return null;
  let anchorWorldMm: Vec3Mm = { x: 0, y: 0, z: 0 };
  let preferredFeatureId: NodeId | null = null;
  if (node.kind === 'body') {
    preferredFeatureId = node.sourceFeatureId;
    const mesh = meshes.find((m) => m.featureId === node.sourceFeatureId);
    if (mesh) anchorWorldMm = bodyBoundsCenter(mesh.mesh);
  } else if (node.kind === 'sketch') {
    anchorWorldMm = resolvePlaneNodeFrame(doc, node.planeId, lastRebuild).origin;
  } else if (node.kind === 'plane') {
    anchorWorldMm = resolvePlaneNodeFrame(doc, node.id, lastRebuild).origin;
  } else if (node.kind === 'axis') {
    anchorWorldMm = node.originMm;
  } else if (node.kind === 'point') {
    anchorWorldMm = node.positionMm;
  }
  const face = ensureFallbackFace(doc, lastRebuild, meshes, current, preferredFeatureId);
  return applyReferenceToHoleDraft(
    current,
    {
      kind: 'outliner',
      id: node.id,
      label: node.name,
      anchorWorldMm,
    },
    selectedPointIndex,
    face,
  );
}
