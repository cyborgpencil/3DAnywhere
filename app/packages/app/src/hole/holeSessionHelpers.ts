import {
  isFeatureEnabled,
  updateFeatureCommand,
  type FacePlaneSource,
  type Feature,
  type HoleFeature,
  type NodeId,
  type ProjectDocument,
  type Vec2Mm,
  type Vec3Mm,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef, ToolPreviewTone, WorldSolidMesh } from '@3da/render';
import { HOLE_DEFAULTS } from '../../../features/hole/src/manifest';
import type { HoleDraft, HoleFacePlane } from '../../../features/hole/src/index';
import {
  collectHistoryTaggedFaces,
  evaluateSelectedFaceForSketch,
  formatFaceRoleLabel,
  matchPickedFace,
  resolveFacePlane,
} from '../../../features/sketch-on-face/src/index';
import { extractHoleSketchPoints, resolveSelectedPartSketchId } from '../model/partSketchInput';
import { pickFacePointAt } from '../model/pickFaceAdapter';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import { getLoadedWorldView, loadWorldView, type WorldViewModule } from '../world/worldViewLoader';
import type { HoleHoverState } from './HoleCanvasOverlay';
import type { getLoadedHoleFeature } from './holeFeatureLoader';
import { pickCanvasHoleReference } from './holeReferencePick';
import type { HoleSessionDeps } from './useHoleSession';

function roundCoordMm(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function worldToFace2D(plane: HoleFacePlane, worldMm: Vec3Mm): Vec2Mm {
  const nLen = Math.hypot(plane.normal.x, plane.normal.y, plane.normal.z) || 1;
  const nx = plane.normal.x / nLen;
  const ny = plane.normal.y / nLen;
  const nz = plane.normal.z / nLen;
  const xLen = Math.hypot(plane.xAxis.x, plane.xAxis.y, plane.xAxis.z) || 1;
  const xx = plane.xAxis.x / xLen;
  const xy = plane.xAxis.y / xLen;
  const xz = plane.xAxis.z / xLen;
  const yx = ny * xz - nz * xy;
  const yy = nz * xx - nx * xz;
  const yz = nx * xy - ny * xx;
  const dx = worldMm.x - plane.originMm.x;
  const dy = worldMm.y - plane.originMm.y;
  const dz = worldMm.z - plane.originMm.z;
  return {
    x: roundCoordMm(dx * xx + dy * xy + dz * xz),
    y: roundCoordMm(dx * yx + dy * yy + dz * yz),
  };
}

export function holeValidationError(draft: HoleDraft | null): string | undefined {
  if (!draft) return 'Hole is not open.';
  if (!draft.face) return 'Click a planar face to place a hole.';
  if (draft.pointsMm.length === 0) return 'Click a point on the face to place a hole.';
  if (!Number.isFinite(draft.diameterMm) || draft.diameterMm <= 0) {
    return 'Diameter must be greater than 0.';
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

export function findFeatureName(doc: ProjectDocument, featureId: NodeId): string | undefined {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'component') continue;
    const found = node.features.find((f) => f.id === featureId);
    if (found) return found.name;
  }
  return undefined;
}

function findFallbackBodyFaceForHole(
  doc: ProjectDocument,
  lastRebuild: RebuildResult | null,
  meshes: readonly BodyMeshView[],
): {
  readonly face: FacePlaneSource;
  readonly targetBodyId: NodeId;
  readonly faceLabel: string;
  readonly facePlane: HoleFacePlane;
} | null {
  for (const mesh of meshes) {
    const featureId = mesh.featureId ?? mesh.handleId;
    const tagged = collectHistoryTaggedFaces(doc, lastRebuild, featureId);
    const featureName = findFeatureName(doc, featureId) ?? 'Body';
    let best: {
      readonly face: FacePlaneSource;
      readonly targetBodyId: NodeId;
      readonly faceLabel: string;
      readonly facePlane: HoleFacePlane;
      readonly zScore: number;
    } | null = null;
    for (const face of tagged) {
      const plane = resolveFacePlane(doc, lastRebuild, {
        kind: 'face',
        featureId,
        role: face.role,
      });
      if (!plane) continue;
      const zScore = plane.normal.z > 0.5 ? plane.originMm.z + 1000 : plane.originMm.z;
      if (!best || zScore > best.zScore) {
        best = {
          face: { kind: 'face', featureId, role: face.role },
          targetBodyId: featureId,
          faceLabel: formatFaceRoleLabel(face.role, featureName, plane),
          facePlane: plane,
          zScore,
        };
      }
    }
    if (best) return best;
  }
  return null;
}

export function createInitialHoleDraft(deps: {
  readonly doc: ProjectDocument;
  readonly lastRebuild: RebuildResult | null;
  readonly meshes: readonly BodyMeshView[];
  readonly solids: readonly WorldSolidMesh[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly pickedSketchIds?: ReadonlySet<string> | undefined;
}): HoleDraft {
  const evalFace = evaluateSelectedFaceForSketch({
    doc: deps.doc,
    built: deps.lastRebuild,
    solids: deps.meshes,
    selectedSolids: deps.selectedSolids,
  });
  const selectedSketchId = resolveSelectedPartSketchId({
    doc: deps.doc,
    selectedSolids: deps.selectedSolids,
    pickedSketchIds: deps.pickedSketchIds,
  });
  const sel = deps.selectedSolids[0];
  const solid = sel ? deps.solids.find((s) => s.handleId === sel.handleId) : undefined;
  const fallbackFace =
    !evalFace.ok && selectedSketchId && isFeatureEnabled('partSketchInputs')
      ? findFallbackBodyFaceForHole(deps.doc, deps.lastRebuild, deps.meshes)
      : null;
  const face = evalFace.ok
    ? { kind: 'face' as const, featureId: evalFace.featureId, role: evalFace.role }
    : (fallbackFace?.face ?? null);
  const facePlane = evalFace.ok ? evalFace.plane : (fallbackFace?.facePlane ?? null);
  const targetBodyId = evalFace.ok
    ? (solid?.featureId ?? evalFace.featureId)
    : (fallbackFace?.targetBodyId ?? null);
  const faceLabel = evalFace.ok ? evalFace.label : (fallbackFace?.faceLabel ?? '');
  const sketchPoints =
    selectedSketchId && facePlane && isFeatureEnabled('partSketchInputs')
      ? extractHoleSketchPoints(deps.doc, selectedSketchId, facePlane)
      : [];
  return {
    face,
    targetBodyId,
    faceLabel,
    facePlane,
    pointsMm: sketchPoints,
    consumedSketchId: selectedSketchId,
    holeType: HOLE_DEFAULTS.holeType,
    diameterMm: HOLE_DEFAULTS.diameterMm,
    depthMode: HOLE_DEFAULTS.depthMode,
    distanceDepthMm: HOLE_DEFAULTS.distanceDepthMm,
    counterboreDiameterMm: HOLE_DEFAULTS.counterboreDiameterMm,
    counterboreDepthMm: HOLE_DEFAULTS.counterboreDepthMm,
    countersinkDiameterMm: HOLE_DEFAULTS.countersinkDiameterMm,
    countersinkAngleDeg: HOLE_DEFAULTS.countersinkAngleDeg,
    reference: null,
    referencePicking: false,
    referenceOffsetMm: 10,
    referenceOffsetYMm: 0,
  };
}

export function draftFromExistingHole(
  doc: ProjectDocument,
  lastRebuild: RebuildResult | null,
  feature: HoleFeature,
): HoleDraft {
  const plane = resolveFacePlane(doc, lastRebuild, feature.face);
  const featureName = findFeatureName(doc, feature.face.featureId) ?? 'Feature';
  const label = formatFaceRoleLabel(feature.face.role, featureName, plane ?? undefined);
  return {
    face: feature.face,
    targetBodyId: feature.targetBodyId ?? feature.face.featureId,
    faceLabel: label,
    facePlane: plane,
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
    reference: null,
    referencePicking: false,
    referenceOffsetMm: 10,
    referenceOffsetYMm: 0,
  };
}

function resolvePickedHoleFace(
  deps: HoleSessionDeps,
  worldView: WorldViewModule,
  pointPx: { readonly x: number; readonly y: number },
) {
  const hit = pickFacePointAt(worldView, {
    camera: deps.camera,
    viewport: deps.viewport,
    point: pointPx,
    solids: deps.solids,
  });
  if (!hit || hit.ref.faceId === undefined) return null;
  const solid = deps.meshes.find((s) => s.handleId === hit.ref.handleId);
  const group = solid?.mesh.faceGroups?.find((g) => g.faceId === hit.ref.faceId);
  if (!solid || !group || group.planar !== true || !group.plane) {
    return { status: 'untagged' as const };
  }
  const history = collectHistoryTaggedFaces(deps.doc, deps.lastRebuild, solid.featureId);
  const match = matchPickedFace(group.plane, history);
  if (!match) return { status: 'untagged' as const };
  const featureName = findFeatureName(deps.doc, match.featureId) ?? 'Feature';
  return {
    status: 'ok' as const,
    face: { kind: 'face' as const, featureId: match.featureId, role: match.role },
    targetBodyId: solid.featureId ?? match.featureId,
    faceLabel: formatFaceRoleLabel(match.role, featureName, match.plane),
    plane: match.plane,
    pointMm: hit.pointMm,
  };
}

function isSameHoleFace(a: FacePlaneSource, b: FacePlaneSource): boolean {
  return a.featureId === b.featureId && a.role === b.role;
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
      const pickedRef = pickCanvasHoleReference(
        deps,
        worldView,
        pointPx,
        current,
        selectedPointIndex,
      );
      if (!pickedRef) {
        deps.showToast('Click an edge, node, body, or Outliner item as reference', 'warn');
        return;
      }
      setSelectedPointIndex(pickedRef.nextSelectedPointIndex);
      commitDraftState(pickedRef.nextDraft);
      return;
    }
    const picked = resolvePickedHoleFace(deps, worldView, pointPx);
    if (!picked) {
      deps.showToast('Click a planar face to place a hole', 'warn');
      return;
    }
    if (picked.status === 'untagged') {
      deps.showToast('Face has no stable reference yet', 'warn');
      return;
    }
    if (current.pointsMm.length > 0 && current.face && !isSameHoleFace(current.face, picked.face)) {
      deps.showToast('All holes in one feature must be on the same planar face', 'warn');
      return;
    }
    setSelectedPointIndex(current.pointsMm.length);
    commitDraftState({
      ...current,
      face: picked.face,
      targetBodyId: picked.targetBodyId,
      faceLabel: picked.faceLabel,
      facePlane: picked.plane,
      pointsMm: [...current.pointsMm, worldToFace2D(picked.plane, picked.pointMm)],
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
  if (!current || current.referencePicking) {
    setHoverState(null);
    return;
  }
  const worldView = getLoadedWorldView();
  if (!worldView) {
    void loadWorldView().catch(() => undefined);
    return;
  }
  const picked = resolvePickedHoleFace(deps, worldView, pointPx);
  const lockedMismatch =
    picked?.status === 'ok' &&
    current.pointsMm.length > 0 &&
    current.face !== null &&
    !isSameHoleFace(current.face, picked.face);
  if (!picked || picked.status !== 'ok' || lockedMismatch) {
    setHoverState(null);
    return;
  }
  setHoverState({
    screenPx: pointPx,
    pt2dMm: worldToFace2D(picked.plane, picked.pointMm),
    plane: picked.plane,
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
