import type {
  FacePlaneSource,
  Feature,
  HoleFeature,
  NodeId,
  ProjectDocument,
  ToolPreviewTone,
  Vec2Mm,
  Vec3Mm,
} from '@3da/core';
import type { HoleDraft, HoleFacePlane } from './types';

export type HoleHoverState = {
  readonly screenPx: { readonly x: number; readonly y: number };
  readonly pt2dMm: Vec2Mm;
  readonly plane: HoleFacePlane;
  readonly targetBboxMm?: { readonly min: Vec3Mm; readonly max: Vec3Mm } | undefined;
  readonly faceLabel?: string | undefined;
};

export function holeValidationError(draft: HoleDraft | null): string | undefined {
  if (!draft) return 'Hole is not open.';
  if (!draft.face) return 'Hover and click any face to place a hole.';
  if (draft.pointsMm.length === 0) return 'Click a point on the face to place a hole.';
  if (draft.reference2Error) return draft.reference2Error;
  if (!Number.isFinite(draft.diameterMm) || draft.diameterMm <= 0) {
    return 'Diameter must be greater than 0.';
  }
  if (
    (draft.holeCount ?? 1) >= 2 &&
    (!Number.isFinite(draft.holeSpacingMm) || (draft.holeSpacingMm ?? 0) <= 0)
  ) {
    return 'Hole spacing must be greater than 0.';
  }
  if (
    draft.depthMode === 'distance' &&
    (!Number.isFinite(draft.distanceDepthMm) || draft.distanceDepthMm <= 0)
  ) {
    return 'Depth must be greater than 0.';
  }
  if (draft.holeType === 'counterbore' || draft.holeType === 'counterdrill') {
    if (
      !Number.isFinite(draft.counterboreDiameterMm) ||
      draft.counterboreDiameterMm <= draft.diameterMm
    ) {
      return 'Counterbore diameter must exceed hole diameter.';
    }
    if (!Number.isFinite(draft.counterboreDepthMm) || draft.counterboreDepthMm <= 0) {
      return 'Counterbore depth must be greater than 0.';
    }
  }
  if (draft.holeType === 'countersink') {
    if (
      !Number.isFinite(draft.countersinkDiameterMm) ||
      draft.countersinkDiameterMm <= draft.diameterMm
    ) {
      return 'Countersink diameter must exceed hole diameter.';
    }
  }
  if (
    (draft.holeType === 'countersink' || draft.holeType === 'counterdrill') &&
    (!Number.isFinite(draft.countersinkAngleDeg) ||
      draft.countersinkAngleDeg <= 0 ||
      draft.countersinkAngleDeg >= 180)
  ) {
    return 'Countersink angle must be between 0° and 180°.';
  }
  if (draft.holeType === 'external-thread' && !draft.thread?.cylinderAxis) {
    return 'Click a cylindrical face on a boss for External thread.';
  }
  if (draft.holeType === 'threaded' && draft.thread?.entryMode === 'countersink') {
    const minorDiaMm = draft.thread.resolvedSpec?.minorDiaMm ?? draft.diameterMm;
    if (
      !Number.isFinite(draft.countersinkDiameterMm) ||
      draft.countersinkDiameterMm <= minorDiaMm
    ) {
      return 'Countersink diameter must exceed minor bore diameter.';
    }
  }
  return undefined;
}

export function buildPreviewHoleFeature(draft: HoleDraft): HoleFeature {
  const isThreadMode = draft.holeType === 'threaded' || draft.holeType === 'external-thread';
  const threadSpec = isThreadMode ? draft.thread?.resolvedSpec : undefined;
  const diameterMm = threadSpec
    ? draft.holeType === 'external-thread'
      ? threadSpec.majorDiaMm
      : threadSpec.minorDiaMm
    : draft.diameterMm;
  const hasCountersink =
    draft.holeType === 'countersink' ||
    (draft.holeType === 'threaded' && threadSpec?.entryMode === 'countersink');
  return {
    id: 'preview-hole',
    name: 'Preview',
    suppressed: false,
    kind: 'hole',
    face: draft.face as FacePlaneSource,
    ...(draft.targetBodyId ? { targetBodyId: draft.targetBodyId } : {}),
    ...(draft.directFacePlane ? { facePlane: draft.directFacePlane } : {}),
    pointsMm: draft.pointsMm.map((pt) => ({ ...pt })),
    holeType: draft.holeType,
    diameterMm,
    depth: draft.depthMode === 'through' ? 'through' : draft.distanceDepthMm,
    ...(threadSpec ? { threadSpec } : {}),
    ...(draft.holeType === 'counterbore' || draft.holeType === 'counterdrill'
      ? {
          counterboreDiameterMm: draft.counterboreDiameterMm,
          counterboreDepthMm: draft.counterboreDepthMm,
        }
      : {}),
    ...(hasCountersink
      ? {
          countersinkDiameterMm: draft.countersinkDiameterMm,
          countersinkAngleDeg: draft.countersinkAngleDeg,
        }
      : draft.holeType === 'counterdrill'
        ? { countersinkAngleDeg: draft.countersinkAngleDeg }
        : {}),
  };
}

/** Builds the preview feature list with the draft Hole inserted or replacing the edited row. */
export function buildHolePreviewFeatureList(
  features: readonly Feature[],
  editingFeatureId: NodeId | null,
  draft: HoleDraft,
): Feature[] {
  const temp = buildPreviewHoleFeature(draft);
  if (!editingFeatureId) return [...features, temp];
  return features.map((f) => (f.id === editingFeatureId ? { ...temp, id: f.id, name: f.name } : f));
}

/** Tool-body overlay tone: the whole changed body previews as `add` while the draft is valid, else `null`. */
export function holeToolPreviewTone(draft: HoleDraft | null): ToolPreviewTone | null {
  return holeValidationError(draft) === undefined ? 'add' : null;
}

function holeSignature(feature: HoleFeature): string {
  return JSON.stringify([
    feature.face.featureId,
    feature.face.role,
    feature.targetBodyId ?? null,
    feature.pointsMm.map((pt) => [pt.x, pt.y]),
    feature.holeType,
    feature.diameterMm,
    feature.depth,
    feature.counterboreDiameterMm ?? null,
    feature.counterboreDepthMm ?? null,
    feature.countersinkDiameterMm ?? null,
    feature.countersinkAngleDeg ?? null,
    feature.threadSpec ?? null,
  ]);
}

/** True when the draft would not change the stored feature (re-editing unchanged values adds no undo step). */
export function holeDraftMatchesFeature(draft: HoleDraft, feature: Feature | undefined): boolean {
  if (!feature || feature.kind !== 'hole' || !draft.face) return false;
  const stored: HoleFeature = {
    ...feature,
    targetBodyId: feature.targetBodyId ?? feature.face.featureId,
  };
  const next: HoleFeature = {
    ...buildPreviewHoleFeature(draft),
    targetBodyId: draft.targetBodyId ?? draft.face.featureId,
  };
  return holeSignature(stored) === holeSignature(next);
}

export function buildHoleMeta(
  doc: ProjectDocument,
  features: readonly Feature[],
  draft: HoleDraft | null,
  editingId: NodeId | null,
  findFeatureName: (doc: ProjectDocument, featureId: NodeId) => string | undefined,
) {
  const comp = doc.nodes[doc.activeComponentId];
  const raw = comp?.kind === 'component' ? comp.name : 'Part 1';
  const m = /^Component (\d+)$/.exec(raw);
  const partLabel = m?.[1] ? `Part ${m[1]}` : raw;
  const sourceName = draft?.face ? findFeatureName(doc, draft.face.featureId) : undefined;
  const contextLabel = sourceName ? `${partLabel} · ${sourceName}` : partLabel;
  const editingFeature = editingId ? features.find((f) => f.id === editingId) : undefined;
  const holeCount = features.filter((f) => f.kind === 'hole').length + 1;
  return { contextLabel, featureLabel: editingFeature?.name ?? `Hole ${String(holeCount)}` };
}
