import type { CameraState, FacePlaneSource, NodeId, ProjectDocument, Vec3Mm } from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { WorldSolidMesh } from '@3da/render';
import {
  applyHoleSpacingPattern,
  computeEdgeTangent2d,
  computePointFromHoleReference,
  computeSensibleHoleOffsetMm,
  inferEdgeNormalSign,
  solveTwoHoleReferences2D,
  type HoleDraft,
  type HoleFacePlane,
  type HoleReferenceSpec,
} from '../../../features/hole/src/index';
import type { UniversalSnapMatch } from '../../../features/ref-center-snap/src/types';
import {
  collectHistoryTaggedFaces,
  formatFaceRoleLabel,
} from '../../../features/sketch-on-face/src/index';
import { pickSolidElementAt } from '../model/pickFaceAdapter';
import type { BodyMeshView } from '../model/rebuildController';
import { resolvePlaneNodeFrame } from '../sketchProjection';
import type { WorldViewModule } from '../world/worldViewLoader';
import { pickPlanarFaceReference } from './holeFaceReferencePick';
import { findFeatureName, worldToFace2D } from './holeFaceResolve';
import {
  bodyBoundsCenter,
  pickBodyEdgeSegment,
  pickExistingHoleCenter,
  pickVertexOrSketchNode,
} from './holeReferenceElements';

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

function applySlot2Reference(
  draft: HoleDraft,
  firstRef: HoleReferenceSpec,
  spec: HoleReferenceSpec,
  defaultOffsetMm: number,
  targetIdx: number,
  seedPoint2d: { readonly x: number; readonly y: number } | undefined,
): { readonly nextDraft: HoleDraft; readonly nextSelectedPointIndex: number } {
  const count = draft.holeCount ?? 1;
  const off1 = draft.referenceOffsetMm ?? defaultOffsetMm;
  const off2 =
    draft.reference2OffsetEdited === true
      ? (draft.reference2OffsetMm ?? defaultOffsetMm)
      : defaultOffsetMm;
  const solved = solveTwoHoleReferences2D(firstRef, off1, spec, off2, seedPoint2d);
  return {
    nextSelectedPointIndex: count >= 2 ? 0 : targetIdx,
    nextDraft: {
      ...draft,
      ...(solved.ok
        ? {
            pointsMm: buildAppliedRefPoints(
              draft,
              solved.point,
              targetIdx,
              draft.spacingDirection2d,
            ),
          }
        : {}),
      reference2: spec,
      referencePicking: false,
      referencePickSlot: null,
      reference2OffsetMm: off2,
      reference2Error: solved.ok ? null : solved.reason,
    },
  };
}

function applySlot1Reference(
  draft: HoleDraft,
  spec: HoleReferenceSpec,
  defaultOffsetMm: number,
  targetIdx: number,
  seedPoint2d: { readonly x: number; readonly y: number } | undefined,
  tangentDir: { readonly x: number; readonly y: number } | undefined,
  fallbackFace?: {
    readonly face: FacePlaneSource;
    readonly targetBodyId: NodeId | null;
    readonly faceLabel: string;
    readonly facePlane: HoleFacePlane;
  } | null,
): { readonly nextDraft: HoleDraft; readonly nextSelectedPointIndex: number } {
  const count = draft.holeCount ?? 1;
  const offsetMm =
    draft.referenceOffsetEdited === true
      ? (draft.referenceOffsetMm ?? defaultOffsetMm)
      : defaultOffsetMm;
  const offsetYMm = draft.referenceOffsetYMm ?? 0;
  const solvedTwo = draft.reference2
    ? solveTwoHoleReferences2D(
        spec,
        offsetMm,
        draft.reference2,
        draft.reference2OffsetMm ?? defaultOffsetMm,
        seedPoint2d,
      )
    : null;
  const computedPt = solvedTwo
    ? solvedTwo.ok
      ? solvedTwo.point
      : (seedPoint2d ?? computePointFromHoleReference(spec, offsetMm, offsetYMm, seedPoint2d))
    : computePointFromHoleReference(spec, offsetMm, offsetYMm, seedPoint2d);
  return {
    nextSelectedPointIndex: count >= 2 ? 0 : targetIdx,
    nextDraft: {
      ...draft,
      ...(draft.face === null && fallbackFace ? fallbackFace : {}),
      pointsMm: buildAppliedRefPoints(draft, computedPt, targetIdx, tangentDir),
      reference: spec,
      referencePicking: false,
      referencePickSlot: null,
      referenceOffsetMm: offsetMm,
      referenceOffsetYMm: offsetYMm,
      reference2Error: solvedTwo && !solvedTwo.ok ? solvedTwo.reason : null,
      spacingDirection2d: tangentDir ?? draft.spacingDirection2d,
    },
  };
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
  slot: 1 | 2 = 1,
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
  if (slot === 2 && draft.reference) {
    return applySlot2Reference(
      draft,
      draft.reference,
      spec,
      defaultOffsetMm,
      targetIdx,
      seedPoint2d,
    );
  }
  return applySlot1Reference(
    draft,
    spec,
    defaultOffsetMm,
    targetIdx,
    seedPoint2d,
    tangentDir,
    fallbackFace,
  );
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
  slot: 1 | 2 = 1,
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
    slot,
  );
}

type CanvasRefPickDeps = {
  readonly doc: ProjectDocument;
  readonly lastRebuild: RebuildResult | null;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly meshes: readonly BodyMeshView[];
  readonly solids: readonly WorldSolidMesh[];
};

function pickHoleCenterOrNodeRef(
  deps: CanvasRefPickDeps,
  worldView: WorldViewModule,
  pointPx: { readonly x: number; readonly y: number },
  current: HoleDraft,
  selectedPointIndex: number | null,
  slot: 1 | 2,
) {
  const holeCenterHit = pickExistingHoleCenter(
    deps.doc,
    deps.lastRebuild,
    worldView,
    deps.camera,
    deps.viewport,
    pointPx,
  );
  if (holeCenterHit) {
    const face = ensureFallbackFace(deps.doc, deps.lastRebuild, deps.meshes, current);
    return applyReferenceToHoleDraft(
      current,
      {
        kind: 'hole-center',
        id: holeCenterHit.id,
        label: holeCenterHit.label,
        anchorWorldMm: holeCenterHit.worldMm,
      },
      selectedPointIndex,
      face,
      slot,
    );
  }
  const nodeHit = pickVertexOrSketchNode(
    deps.doc,
    deps.lastRebuild,
    deps.meshes,
    worldView,
    deps.camera,
    deps.viewport,
    pointPx,
    current.facePlane,
  );
  if (!nodeHit) return null;
  const face = ensureFallbackFace(deps.doc, deps.lastRebuild, deps.meshes, current);
  return applyReferenceToHoleDraft(
    current,
    { kind: 'node', id: nodeHit.id, label: nodeHit.label, anchorWorldMm: nodeHit.worldMm },
    selectedPointIndex,
    face,
    slot,
  );
}

function pickEdgeOrVertexRef(
  deps: CanvasRefPickDeps,
  worldView: WorldViewModule,
  pointPx: { readonly x: number; readonly y: number },
  current: HoleDraft,
  selectedPointIndex: number | null,
  slot: 1 | 2,
) {
  const pointRef = pickHoleCenterOrNodeRef(
    deps,
    worldView,
    pointPx,
    current,
    selectedPointIndex,
    slot,
  );
  if (pointRef) return pointRef;
  const edgeHit = pickBodyEdgeSegment(
    deps.doc,
    deps.meshes,
    worldView,
    deps.camera,
    deps.viewport,
    pointPx,
    current.facePlane,
  );
  if (!edgeHit) return null;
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
    slot,
  );
}

/** Resolves an active Universal Reference Autosnap match into a Hole reference. */
export function resolveUniversalSnapHoleReference(
  deps: CanvasRefPickDeps,
  match: UniversalSnapMatch,
  current: HoleDraft,
  selectedPointIndex: number | null,
  slot: 1 | 2 = 1,
): { readonly nextDraft: HoleDraft; readonly nextSelectedPointIndex: number } | null {
  const { target } = match;
  const featureName =
    (target.featureId ? findFeatureName(deps.doc, target.featureId) : undefined) ?? 'Body';
  const face = ensureFallbackFace(
    deps.doc,
    deps.lastRebuild,
    deps.meshes,
    current,
    target.featureId,
  );
  const kind =
    target.kind === 'circle-center'
      ? 'hole-center'
      : target.kind === 'face-center'
        ? 'face'
        : target.kind === 'part-center'
          ? 'object'
          : 'node';
  return applyReferenceToHoleDraft(
    current,
    {
      kind,
      id: target.id,
      label: `${featureName} · ${target.label}`,
      anchorWorldMm: target.worldMm,
    },
    selectedPointIndex,
    face,
    slot,
  );
}

/** Picks a canvas hole center, vertex/node, edge, planar face, or solid object as the Hole reference. */
export function pickCanvasHoleReference(
  deps: CanvasRefPickDeps,
  worldView: WorldViewModule,
  pointPx: { readonly x: number; readonly y: number },
  current: HoleDraft,
  selectedPointIndex: number | null,
  slot: 1 | 2 = 1,
): { readonly nextDraft: HoleDraft; readonly nextSelectedPointIndex: number } | null {
  const edgeOrVert = pickEdgeOrVertexRef(
    deps,
    worldView,
    pointPx,
    current,
    selectedPointIndex,
    slot,
  );
  if (edgeOrVert) return edgeOrVert;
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
  return pickBodyObjectReference(deps, worldView, pointPx, current, selectedPointIndex, slot);
}

/** Resolves any document node clicked in the Outliner into a Hole reference. */
export function resolveOutlinerHoleReference(
  doc: ProjectDocument,
  lastRebuild: RebuildResult | null,
  meshes: readonly BodyMeshView[],
  nodeId: NodeId,
  current: HoleDraft,
  selectedPointIndex: number | null,
  slot: 1 | 2 = 1,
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
    slot,
  );
}
