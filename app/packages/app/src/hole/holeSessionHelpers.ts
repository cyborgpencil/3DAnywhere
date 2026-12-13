import {
  updateFeatureCommand,
  type FacePlaneSource,
  type Feature,
  type HoleFeature,
  type NodeId,
} from '@3da/core';
import type { ToolPreviewTone } from '@3da/render';
import { applyHoleSpacingPattern, type HoleDraft } from '../../../features/hole/src/index';
import type { AppRuntime } from '../runtime';
import { scheduleRefSnapPreload } from '../snap/refSnapLoader';
import { clearUniversalSnap, probeUniversalSnap } from '../snap/universalSnapHelper';
import { getLoadedWorldView, loadWorldView, type WorldViewModule } from '../world/worldViewLoader';
import type { HoleHoverState } from './HoleCanvasOverlay';
import { estimateFaceSpan2DMm } from './holeFaceReferencePick';
import { findFeatureName, resolvePickedHoleFace, worldToFace2D } from './holeFaceResolve';
import type { getLoadedHoleFeature } from './holeFeatureLoader';
import { pickCanvasHoleReference, resolveUniversalSnapHoleReference } from './holeReferencePick';
import type { HoleSessionDeps } from './useHoleSession';

export { createInitialHoleDraft, draftFromExistingHole } from './holeDraftInit';
export {
  findFeatureName,
  findSolidBboxForBody,
  projectPointerOntoHolePlane,
  worldToFace2D,
} from './holeFaceResolve';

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
  if (draft.holeType === 'counterbore') {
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
    if (
      !Number.isFinite(draft.countersinkAngleDeg) ||
      draft.countersinkAngleDeg <= 0 ||
      draft.countersinkAngleDeg >= 180
    ) {
      return 'Countersink angle must be between 0° and 180°.';
    }
  }
  return undefined;
}

export function buildPreviewHoleFeature(draft: HoleDraft): HoleFeature {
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
    diameterMm: draft.diameterMm,
    depth: draft.depthMode === 'through' ? 'through' : draft.distanceDepthMm,
    ...(draft.holeType === 'counterbore'
      ? {
          counterboreDiameterMm: draft.counterboreDiameterMm,
          counterboreDepthMm: draft.counterboreDepthMm,
        }
      : {}),
    ...(draft.holeType === 'countersink'
      ? {
          countersinkDiameterMm: draft.countersinkDiameterMm,
          countersinkAngleDeg: draft.countersinkAngleDeg,
        }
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

function isSameHoleFace(a: FacePlaneSource, b: FacePlaneSource): boolean {
  return a.featureId === b.featureId && a.role === b.role;
}

function probeHoleSnap(
  deps: HoleSessionDeps,
  worldView: WorldViewModule,
  pointPx: { readonly x: number; readonly y: number },
) {
  return probeUniversalSnap({
    worldView,
    camera: deps.camera,
    viewport: deps.viewport,
    pointerPx: pointPx,
    solids: deps.solids,
    enabled: deps.runtime.snapSettings.getSettings().enabled,
    coarse: deps.runtime.getLastInputDevice() === 'touch',
    displayUnit: deps.doc.units.displayUnit,
    precision: deps.doc.units.precision,
  });
}

function isWorldPointOnHolePlane(
  plane: NonNullable<HoleDraft['facePlane']>,
  pt: { readonly x: number; readonly y: number; readonly z: number },
): boolean {
  const dx = pt.x - plane.originMm.x;
  const dy = pt.y - plane.originMm.y;
  const dz = pt.z - plane.originMm.z;
  return Math.abs(dx * plane.normal.x + dy * plane.normal.y + dz * plane.normal.z) <= 0.5;
}

function handleHoleReferenceClick(
  deps: HoleSessionDeps,
  worldView: WorldViewModule,
  pointPx: { readonly x: number; readonly y: number },
  current: HoleDraft,
  selectedPointIndex: number | null,
  setSelectedPointIndex: (index: number | null) => void,
  commitDraftState: (next: HoleDraft | null) => void,
): void {
  const slot = current.referencePickSlot ?? 1;
  const snapMatch = probeHoleSnap(deps, worldView, pointPx);
  const pickedRef =
    (snapMatch
      ? resolveUniversalSnapHoleReference(deps, snapMatch, current, selectedPointIndex, slot)
      : null) ??
    pickCanvasHoleReference(deps, worldView, pointPx, current, selectedPointIndex, slot);
  if (!pickedRef) {
    deps.showToast('Click an edge, hole center, vertex, face, or body as reference', 'warn');
    return;
  }
  setSelectedPointIndex(pickedRef.nextSelectedPointIndex);
  commitDraftState(pickedRef.nextDraft);
}

export function handleHoleCanvasClick(
  deps: HoleSessionDeps,
  draftRef: { current: HoleDraft | null },
  pointPx: { readonly x: number; readonly y: number },
  selectedPointIndex: number | null,
  setSelectedPointIndex: (index: number | null) => void,
  commitDraftState: (next: HoleDraft | null) => void,
): void {
  const handleWith = (worldView: WorldViewModule): void => {
    const current = draftRef.current;
    if (!current) return;
    if (current.referencePicking) {
      handleHoleReferenceClick(
        deps,
        worldView,
        pointPx,
        current,
        selectedPointIndex,
        setSelectedPointIndex,
        commitDraftState,
      );
      return;
    }
    const snapMatch = probeHoleSnap(deps, worldView, pointPx);
    const picked = resolvePickedHoleFace(deps, worldView, pointPx);
    if (!picked) {
      deps.showToast('Click any face on a body to place a hole', 'warn');
      return;
    }
    const sameFace = current.face !== null && isSameHoleFace(current.face, picked.face);
    const allowFaceSwitch =
      current.pointsMm.length <= 1 && !current.reference && !current.reference2;
    if (current.pointsMm.length > 0 && current.face && !sameFace && !allowFaceSwitch) {
      deps.showToast('All holes in one feature must be on the same face', 'warn');
      return;
    }
    const clickedWorldMm =
      snapMatch && isWorldPointOnHolePlane(picked.plane, snapMatch.target.worldMm)
        ? snapMatch.target.worldMm
        : picked.pointMm;
    const clickedPt = worldToFace2D(picked.plane, clickedWorldMm);
    const faceSpanMm =
      (sameFace ? current.faceSpanMm : undefined) ??
      estimateFaceSpan2DMm(deps.meshes, picked.targetBodyId, picked.plane);
    const count = current.holeCount ?? 1;
    const replacingSingleHoleOnNewFace =
      current.pointsMm.length > 0 && !sameFace && allowFaceSwitch;
    const nextPoints =
      (current.pointsMm.length === 0 || replacingSingleHoleOnNewFace) && count >= 2
        ? applyHoleSpacingPattern(
            clickedPt,
            count,
            current.holeSpacingMm ?? 15,
            current.spacingDirection2d ?? { x: 1, y: 0 },
          )
        : replacingSingleHoleOnNewFace || current.pointsMm.length === 0
          ? [clickedPt]
          : [...current.pointsMm, clickedPt];
    setSelectedPointIndex(
      replacingSingleHoleOnNewFace || current.pointsMm.length === 0 ? 0 : current.pointsMm.length,
    );
    commitDraftState({
      ...current,
      face: picked.face,
      targetBodyId: picked.targetBodyId,
      faceLabel: picked.faceLabel,
      facePlane: picked.plane,
      directFacePlane: picked.directFacePlane,
      faceSpanMm,
      holeCount: nextPoints.length,
      pointsMm: nextPoints,
    });
  };
  const mod = getLoadedWorldView();
  if (mod) handleWith(mod);
  else void loadWorldView().then(handleWith, () => undefined);
}

export function handleHoleCanvasHover(
  deps: HoleSessionDeps,
  draftRef: { current: HoleDraft | null },
  pointPx: { readonly x: number; readonly y: number },
  setHoverState: (next: HoleHoverState | null) => void,
): void {
  const current = draftRef.current;
  if (!current) {
    clearUniversalSnap();
    setHoverState(null);
    return;
  }
  const worldView = getLoadedWorldView();
  if (!worldView) {
    scheduleRefSnapPreload();
    void loadWorldView().catch(() => undefined);
    return;
  }
  const snapMatch = probeHoleSnap(deps, worldView, pointPx);
  if (current.referencePicking) {
    setHoverState(null);
    return;
  }
  const picked = resolvePickedHoleFace(deps, worldView, pointPx);
  if (!picked) {
    clearUniversalSnap();
    setHoverState(null);
    return;
  }
  const allowFaceSwitch = current.pointsMm.length <= 1 && !current.reference && !current.reference2;
  const lockedMismatch =
    !allowFaceSwitch &&
    current.pointsMm.length > 0 &&
    current.face !== null &&
    !isSameHoleFace(current.face, picked.face);
  if (lockedMismatch) {
    clearUniversalSnap();
    setHoverState(null);
    return;
  }
  const snapped =
    snapMatch && isWorldPointOnHolePlane(picked.plane, snapMatch.target.worldMm)
      ? snapMatch.target.worldMm
      : null;
  const hoveredWorldMm = snapped ?? picked.pointMm;
  const projected = snapped
    ? worldView.projectWorldToScreen(snapped, deps.camera, deps.viewport)
    : null;
  setHoverState({
    screenPx: projected?.visible ? { x: projected.x, y: projected.y } : pointPx,
    pt2dMm: worldToFace2D(picked.plane, hoveredWorldMm),
    plane: picked.plane,
    targetBboxMm: picked.targetBboxMm,
    faceLabel: picked.faceLabel,
  });
}

export function commitHoleWithModule(
  deps: {
    readonly runtime: AppRuntime;
    readonly componentId: NodeId;
    readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  },
  mod: NonNullable<ReturnType<typeof getLoadedHoleFeature>>,
  current: HoleDraft,
  editId: NodeId | null,
  onSuccess: () => void,
  storedFeature?: Feature,
): void {
  if (editId && holeDraftMatchesFeature(current, storedFeature)) {
    onSuccess();
    deps.showToast('Hole applied');
    return;
  }
  try {
    if (editId) {
      deps.runtime.store.dispatch(
        updateFeatureCommand(deps.componentId, editId, mod.buildHoleUpdatePatch(current)),
      );
    } else {
      const applied = mod.applyHoleDraft(deps.runtime.store, current, deps.runtime.nextId);
      if (!applied) {
        deps.showToast('Hole could not be applied', 'warn');
        return;
      }
    }
  } catch (error) {
    deps.showToast(error instanceof Error ? error.message : 'Hole failed', 'warn');
    return;
  }
  if (!editId && current.consumedSketchId) {
    deps.runtime.pickState.clearPicked();
  }
  onSuccess();
  deps.showToast('Hole applied');
}

export function buildHoleMeta(
  deps: HoleSessionDeps,
  draft: HoleDraft | null,
  editingId: NodeId | null,
) {
  const comp = deps.doc.nodes[deps.doc.activeComponentId];
  const raw = comp?.kind === 'component' ? comp.name : 'Part 1';
  const m = /^Component (\d+)$/.exec(raw);
  const partLabel = m?.[1] ? `Part ${m[1]}` : raw;
  const sourceName = draft?.face ? findFeatureName(deps.doc, draft.face.featureId) : undefined;
  const contextLabel = sourceName ? `${partLabel} · ${sourceName}` : partLabel;
  const editingFeature = editingId ? deps.features.find((f) => f.id === editingId) : undefined;
  const holeCount = deps.features.filter((f) => f.kind === 'hole').length + 1;
  return { contextLabel, featureLabel: editingFeature?.name ?? `Hole ${String(holeCount)}` };
}
