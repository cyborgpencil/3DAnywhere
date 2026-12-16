import {
  addFeatureCommand,
  setNodeVisibilityCommand,
  type DocumentStore,
  type FacePlaneSource,
  type HoleFeature,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
  type Vec2Mm,
} from '@3da/core';
import { HOLE_DEFAULTS } from './manifest';
import {
  defaultHoleThreadDraft,
  holeThreadDraftFromSpec,
  resolveHoleThreadSpec,
} from './holeThreadResolve';
import type { HoleDraft, HoleFacePlane, HoleValidationResult } from './types';

/** Returns the next chronological `Hole N` name in the active component. */
export function nextHoleFeatureName(doc: ProjectDocument): string {
  const component = doc.nodes[doc.activeComponentId];
  const count =
    component?.kind === 'component'
      ? component.features.filter((feature) => feature.kind === 'hole').length + 1
      : 1;
  return `Hole ${String(count)}`;
}

/** Creates a default Hole draft (Simple, Ø 6.40 mm, Through all), optionally pre-bound to a face. */
export function defaultHoleDraft(initialFace?: {
  readonly face: FacePlaneSource;
  readonly targetBodyId: NodeId | null;
  readonly faceLabel: string;
  readonly facePlane: HoleFacePlane;
}): HoleDraft {
  return {
    face: initialFace?.face ?? null,
    targetBodyId: initialFace?.targetBodyId ?? null,
    faceLabel: initialFace?.faceLabel ?? '',
    facePlane: initialFace?.facePlane ?? null,
    directFacePlane: null,
    pointsMm: [],
    holeType: HOLE_DEFAULTS.holeType,
    diameterMm: HOLE_DEFAULTS.diameterMm,
    depthMode: HOLE_DEFAULTS.depthMode,
    distanceDepthMm: HOLE_DEFAULTS.distanceDepthMm,
    counterboreDiameterMm: HOLE_DEFAULTS.counterboreDiameterMm,
    counterboreDepthMm: HOLE_DEFAULTS.counterboreDepthMm,
    countersinkDiameterMm: HOLE_DEFAULTS.countersinkDiameterMm,
    countersinkAngleDeg: HOLE_DEFAULTS.countersinkAngleDeg,
    thread: defaultHoleThreadDraft(),
    reference: null,
    referencePicking: false,
    referencePickSlot: null,
    referenceOffsetMm: 10,
    referenceOffsetYMm: 0,
    reference2: null,
    reference2OffsetMm: 10,
    reference2OffsetEdited: false,
    reference2Error: null,
  };
}

/** Hydrates an editable Hole draft from an existing timeline HoleFeature. */
export function draftFromHoleFeature(
  feature: HoleFeature,
  faceLabel: string,
  facePlane: HoleFacePlane | null,
): HoleDraft {
  return {
    face: feature.face,
    targetBodyId: feature.targetBodyId ?? feature.face.featureId,
    faceLabel,
    facePlane,
    directFacePlane: feature.facePlane ?? null,
    pointsMm: feature.pointsMm.map((pt) => ({ ...pt })),
    holeType: feature.holeType,
    diameterMm: feature.diameterMm,
    depthMode: feature.depth === 'through' ? 'through' : 'distance',
    distanceDepthMm:
      typeof feature.depth === 'number' ? feature.depth : HOLE_DEFAULTS.distanceDepthMm,
    counterboreDiameterMm: feature.counterboreDiameterMm ?? HOLE_DEFAULTS.counterboreDiameterMm,
    counterboreDepthMm: feature.counterboreDepthMm ?? HOLE_DEFAULTS.counterboreDepthMm,
    countersinkDiameterMm: feature.countersinkDiameterMm ?? HOLE_DEFAULTS.countersinkDiameterMm,
    countersinkAngleDeg: feature.countersinkAngleDeg ?? HOLE_DEFAULTS.countersinkAngleDeg,
    thread: feature.threadSpec
      ? holeThreadDraftFromSpec(feature.threadSpec)
      : defaultHoleThreadDraft(),
    reference: null,
    referencePicking: false,
    referencePickSlot: null,
    referenceOffsetMm: 10,
    referenceOffsetYMm: 0,
    reference2: null,
    reference2OffsetMm: 10,
    reference2OffsetEdited: false,
    reference2Error: null,
  };
}

/** Validates a Hole draft before preview or commit. */
export function validateHoleDraft(draft: HoleDraft): HoleValidationResult {
  if (!draft.face) {
    return { ok: false, reason: 'Hover and click any face to place a hole.' };
  }
  if (draft.pointsMm.length === 0) {
    return { ok: false, reason: 'Click a point on the face to place a hole.' };
  }
  if (draft.reference2Error) {
    return { ok: false, reason: draft.reference2Error };
  }
  if (!Number.isFinite(draft.diameterMm) || draft.diameterMm <= 0) {
    return { ok: false, reason: 'Diameter must be greater than 0.' };
  }
  if (
    draft.depthMode === 'distance' &&
    (!Number.isFinite(draft.distanceDepthMm) || draft.distanceDepthMm <= 0)
  ) {
    return { ok: false, reason: 'Depth must be greater than 0.' };
  }
  if (draft.holeType === 'counterbore' || draft.holeType === 'counterdrill') {
    if (
      !Number.isFinite(draft.counterboreDiameterMm) ||
      draft.counterboreDiameterMm <= draft.diameterMm
    ) {
      return { ok: false, reason: 'Counterbore diameter must exceed hole diameter.' };
    }
    if (!Number.isFinite(draft.counterboreDepthMm) || draft.counterboreDepthMm <= 0) {
      return { ok: false, reason: 'Counterbore depth must be greater than 0.' };
    }
  }
  if (draft.holeType === 'countersink') {
    if (
      !Number.isFinite(draft.countersinkDiameterMm) ||
      draft.countersinkDiameterMm <= draft.diameterMm
    ) {
      return { ok: false, reason: 'Countersink diameter must exceed hole diameter.' };
    }
  }
  if (
    (draft.holeType === 'countersink' || draft.holeType === 'counterdrill') &&
    (!Number.isFinite(draft.countersinkAngleDeg) ||
      draft.countersinkAngleDeg <= 0 ||
      draft.countersinkAngleDeg >= 180)
  ) {
    return { ok: false, reason: 'Countersink angle must be between 0° and 180°.' };
  }
  if (draft.holeType === 'external-thread' && !draft.thread?.cylinderAxis) {
    return { ok: false, reason: 'Click a cylindrical face on a boss for External thread.' };
  }
  if (draft.holeType === 'threaded' && draft.thread?.entryMode === 'countersink') {
    const resolved = resolveHoleThreadSpec(draft.thread, 'threaded');
    if (
      !Number.isFinite(draft.countersinkDiameterMm) ||
      draft.countersinkDiameterMm <= resolved.spec.minorDiaMm
    ) {
      return { ok: false, reason: 'Countersink diameter must exceed minor bore diameter.' };
    }
  }
  return { ok: true };
}

function copyPoints(points: readonly Vec2Mm[]): Vec2Mm[] {
  return points.map((pt) => ({ x: pt.x, y: pt.y }));
}

/** Builds a serializable `HoleFeature` from a valid `HoleDraft`. */
export function buildHoleFeature(draft: HoleDraft, id: NodeId, name: string): HoleFeature {
  if (!draft.face) {
    throw new Error('Cannot build HoleFeature without a face reference.');
  }
  const isThreadMode = draft.holeType === 'threaded' || draft.holeType === 'external-thread';
  const threadMode = draft.holeType === 'external-thread' ? 'external-thread' : 'threaded';
  const resolved = isThreadMode
    ? resolveHoleThreadSpec(draft.thread ?? defaultHoleThreadDraft(), threadMode)
    : null;
  const diameterMm = resolved
    ? draft.holeType === 'external-thread'
      ? resolved.spec.majorDiaMm
      : resolved.spec.minorDiaMm
    : draft.diameterMm;
  const base = {
    id,
    name,
    suppressed: false,
    kind: 'hole' as const,
    face: { ...draft.face },
    ...(draft.targetBodyId ? { targetBodyId: draft.targetBodyId } : {}),
    ...(draft.directFacePlane ? { facePlane: draft.directFacePlane } : {}),
    pointsMm: copyPoints(draft.pointsMm),
    holeType: draft.holeType,
    diameterMm,
    depth: draft.depthMode === 'through' ? ('through' as const) : draft.distanceDepthMm,
    ...(resolved ? { threadSpec: resolved.spec } : {}),
  };
  if (draft.holeType === 'counterbore') {
    return {
      ...base,
      counterboreDiameterMm: draft.counterboreDiameterMm,
      counterboreDepthMm: draft.counterboreDepthMm,
    };
  }
  if (draft.holeType === 'counterdrill') {
    return {
      ...base,
      counterboreDiameterMm: draft.counterboreDiameterMm,
      counterboreDepthMm: draft.counterboreDepthMm,
      countersinkAngleDeg: draft.countersinkAngleDeg,
    };
  }
  if (
    draft.holeType === 'countersink' ||
    (draft.holeType === 'threaded' && resolved?.spec.entryMode === 'countersink')
  ) {
    return {
      ...base,
      countersinkDiameterMm: draft.countersinkDiameterMm,
      countersinkAngleDeg: draft.countersinkAngleDeg,
    };
  }
  return base;
}

/** Builds the patch object passed to `updateFeatureCommand` when editing an existing Hole. */
export function buildHoleUpdatePatch(draft: HoleDraft): Partial<Omit<HoleFeature, 'id' | 'kind'>> {
  const depth: HoleFeature['depth'] =
    draft.depthMode === 'through' ? 'through' : draft.distanceDepthMm;
  const isThreadMode = draft.holeType === 'threaded' || draft.holeType === 'external-thread';
  const threadMode = draft.holeType === 'external-thread' ? 'external-thread' : 'threaded';
  const resolved = isThreadMode
    ? resolveHoleThreadSpec(draft.thread ?? defaultHoleThreadDraft(), threadMode)
    : null;
  const diameterMm = resolved
    ? draft.holeType === 'external-thread'
      ? resolved.spec.majorDiaMm
      : resolved.spec.minorDiaMm
    : draft.diameterMm;
  const hasCountersink =
    draft.holeType === 'countersink' ||
    (draft.holeType === 'threaded' && resolved?.spec.entryMode === 'countersink');
  const hasCb = draft.holeType === 'counterbore' || draft.holeType === 'counterdrill';
  const hasCsAngle = hasCountersink || draft.holeType === 'counterdrill';
  return {
    ...(draft.face ? { face: { ...draft.face } } : {}),
    ...(draft.targetBodyId ? { targetBodyId: draft.targetBodyId } : {}),
    ...(draft.directFacePlane ? { facePlane: draft.directFacePlane } : { facePlane: undefined }),
    pointsMm: copyPoints(draft.pointsMm),
    holeType: draft.holeType,
    diameterMm,
    depth,
    counterboreDiameterMm: hasCb ? draft.counterboreDiameterMm : undefined,
    counterboreDepthMm: hasCb ? draft.counterboreDepthMm : undefined,
    countersinkDiameterMm: hasCountersink ? draft.countersinkDiameterMm : undefined,
    countersinkAngleDeg: hasCsAngle ? draft.countersinkAngleDeg : undefined,
    threadSpec: resolved?.spec,
  };
}

/** Commits a new Hole feature as a single command (one undo step, one timeline row). */
export function applyHoleDraft(
  store: DocumentStore,
  draft: HoleDraft,
  nextId: IdGenerator,
): { readonly featureId: NodeId; readonly name: string } | null {
  if (!validateHoleDraft(draft).ok) {
    return null;
  }
  const doc = store.getDocument();
  const featureId = nextId();
  const name = nextHoleFeatureName(doc);
  const feature = buildHoleFeature(draft, featureId, name);
  const consumedSketchId =
    draft.consumedSketchId && doc.nodes[draft.consumedSketchId]?.visible
      ? draft.consumedSketchId
      : null;
  const ok = consumedSketchId
    ? store.dispatchBatch(`Add ${name}`, [
        addFeatureCommand(doc.activeComponentId, feature),
        setNodeVisibilityCommand(consumedSketchId, false),
      ])
    : store.dispatch(addFeatureCommand(doc.activeComponentId, feature));
  if (!ok) {
    return null;
  }
  return { featureId, name };
}
