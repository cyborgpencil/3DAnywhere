import type { CutFeature, ExtrudeFeature, Feature, NodeId } from '@3da/core';
import type { ModelSelectionRef } from '@3da/render';
import type { ExtrudeDraft } from '../../../features/extrude/src/index';
import type { BodyMeshView } from './rebuildController';

export function selectedBodyIds(
  selected: readonly ModelSelectionRef[],
  meshes: readonly BodyMeshView[],
): NodeId[] {
  const ids: NodeId[] = [];
  for (const item of selected) {
    if (item.kind !== 'body') continue;
    const mesh = meshes.find((view) => view.handleId === item.handleId);
    if (mesh?.featureId) ids.push(mesh.featureId);
  }
  return ids;
}

function pickedProfileIds(next: ExtrudeDraft): NodeId[] | undefined {
  return next.regionMode === 'pick' && next.profileIds && next.profileIds.length > 0
    ? [...next.profileIds]
    : undefined;
}

function pickedCurveIds(next: ExtrudeDraft): NodeId[] | undefined {
  return next.pickFilter === 'curves' && next.curveIds && next.curveIds.length > 0
    ? [...next.curveIds]
    : undefined;
}

/**
 * The tool-body ghost (turquoise Add, red Cut). It extrudes the same profiles or curves the applied
 * feature will: only the picked ones in Pick/Edges mode, so the preview matches the result.
 */
export function toolPreviewFeature(next: ExtrudeDraft): Feature {
  const pickedIds = pickedProfileIds(next);
  const curveIds = pickedCurveIds(next);
  return {
    id: 'preview-tool',
    name: 'Preview Tool',
    suppressed: false,
    kind: 'extrude',
    sketchId: next.sketchId,
    profileId: null,
    ...(pickedIds ? { profileIds: pickedIds } : {}),
    ...(curveIds ? { curveIds } : {}),
    distanceMm: next.distanceMm,
    direction: next.direction,
    thicknessMm: next.thicknessMm ?? 0,
  };
}

export function previewFeature(next: ExtrudeDraft): Feature {
  const pickedIds = pickedProfileIds(next);
  const curveIds = pickedCurveIds(next);
  if (next.operation === 'cut') {
    return {
      id: 'preview-extrude',
      name: 'Preview',
      suppressed: false,
      kind: 'cut',
      sketchId: next.sketchId,
      profileId: null,
      ...(pickedIds ? { profileIds: pickedIds } : {}),
      ...(curveIds ? { curveIds } : {}),
      distanceMm: next.distanceMm,
      direction: next.direction,
      thicknessMm: next.thicknessMm ?? 0,
      targetBodyIds: next.targetBodyIds,
    };
  }
  const op =
    next.operation === 'intersect' ? 'intersect' : next.operation === 'add' ? 'join' : 'new-body';
  return {
    id: 'preview-extrude',
    name: 'Preview',
    suppressed: false,
    kind: 'extrude',
    sketchId: next.sketchId,
    profileId: null,
    ...(pickedIds ? { profileIds: pickedIds } : {}),
    ...(curveIds ? { curveIds } : {}),
    distanceMm: next.distanceMm,
    direction: next.direction,
    thicknessMm: next.thicknessMm ?? 0,
    ...(op !== 'new-body' ? { operation: op, targetBodyIds: next.targetBodyIds } : {}),
  };
}

export function draftFromFeature(
  feature: ExtrudeFeature | CutFeature,
  selected: readonly ModelSelectionRef[],
  meshes: readonly BodyMeshView[],
): ExtrudeDraft {
  const isCut = feature.kind === 'cut';
  const hasPicked = Boolean(feature.profileIds && feature.profileIds.length > 0);
  const hasCurves = Boolean(feature.curveIds && feature.curveIds.length > 0);
  const operation = isCut
    ? 'cut'
    : feature.operation === 'intersect'
      ? 'intersect'
      : feature.operation === 'new-body'
        ? 'new'
        : 'add';
  const targetBodyIds = isCut
    ? feature.targetBodyIds
    : feature.targetBodyIds && feature.targetBodyIds.length > 0
      ? [...feature.targetBodyIds]
      : selectedBodyIds(selected, meshes);
  return {
    distanceMm: feature.distanceMm,
    direction: feature.direction,
    thicknessMm: feature.thicknessMm ?? 0,
    operation,
    sketchId: feature.sketchId,
    targetBodyIds,
    ...(hasPicked && feature.profileIds
      ? { regionMode: 'pick' as const, profileIds: [...feature.profileIds] }
      : {}),
    ...(hasCurves && feature.curveIds
      ? { pickFilter: 'curves' as const, curveIds: [...feature.curveIds] }
      : hasPicked
        ? { pickFilter: 'profiles' as const }
        : {}),
  };
}

/** True when the draft would not change the stored feature (re-editing unchanged values adds no undo step). */
export function draftMatchesFeature(draft: ExtrudeDraft, feature: Feature | undefined): boolean {
  if (!feature || (feature.kind !== 'extrude' && feature.kind !== 'cut')) return false;
  if (feature.sketchId !== draft.sketchId) return false;
  if ((draft.operation === 'cut') !== (feature.kind === 'cut')) return false;
  if (draft.operation === 'cut' && feature.kind === 'cut') {
    const a = draft.targetBodyIds;
    const b = feature.targetBodyIds;
    if (a.length !== b.length || a.some((id, i) => id !== b[i])) return false;
  } else if (feature.kind === 'extrude') {
    const featOp =
      feature.operation === 'intersect'
        ? 'intersect'
        : feature.operation === 'new-body'
          ? 'new'
          : 'add';
    if (
      draft.operation !== featOp &&
      !(feature.operation === undefined && draft.operation === 'add')
    ) {
      return false;
    }
    const a = draft.targetBodyIds;
    const b = feature.targetBodyIds ?? [];
    if (a.length !== b.length || a.some((id, i) => id !== b[i])) return false;
  }
  const draftPids = draft.regionMode === 'pick' ? (draft.profileIds ?? []) : [];
  const featPids = feature.profileIds ?? [];
  if (draftPids.length !== featPids.length || draftPids.some((id, i) => id !== featPids[i])) {
    return false;
  }
  const draftCids = draft.pickFilter === 'curves' ? (draft.curveIds ?? []) : [];
  const featCids = feature.curveIds ?? [];
  if (draftCids.length !== featCids.length || draftCids.some((id, i) => id !== featCids[i])) {
    return false;
  }
  return (
    feature.distanceMm === draft.distanceMm &&
    feature.direction === draft.direction &&
    (feature.thicknessMm ?? 0) === (draft.thicknessMm ?? 0)
  );
}

export function buildExtrudePreviewFeatures(
  features: readonly Feature[],
  editingFeatureId: NodeId | null,
  next: ExtrudeDraft,
  visibleExtrudableSketchIds: readonly NodeId[],
): Feature[] {
  if (!editingFeatureId && next.allVisibleSketches && visibleExtrudableSketchIds.length > 1) {
    const added = visibleExtrudableSketchIds.map((sid, idx) => ({
      ...previewFeature({ ...next, sketchId: sid, allVisibleSketches: false }),
      id: `preview-extrude-${String(idx)}`,
    }));
    return [...features, ...added];
  }
  const temp = previewFeature(next);
  if (!editingFeatureId) return [...features, temp];
  return features.map((feature) =>
    feature.id === editingFeatureId ? { ...temp, id: feature.id, name: feature.name } : feature,
  );
}

export function buildExtrudeToolPreviewFeatures(
  editingFeatureId: NodeId | null,
  next: ExtrudeDraft,
  visibleExtrudableSketchIds: readonly NodeId[],
): Feature[] {
  if (!editingFeatureId && next.allVisibleSketches && visibleExtrudableSketchIds.length > 1) {
    return visibleExtrudableSketchIds.map((sid, idx) => ({
      ...toolPreviewFeature({ ...next, sketchId: sid, allVisibleSketches: false }),
      id: `preview-tool-${String(idx)}`,
    }));
  }
  return [toolPreviewFeature(next)];
}

export function swappedExtrudeCutName(
  currentName: string,
  nextKind: 'extrude' | 'cut',
  features: readonly Feature[],
): string {
  if (!/^(Extrude|Cut) \d+$/.test(currentName)) return currentName;
  const prefix = nextKind === 'cut' ? 'Cut' : 'Extrude';
  const count = features.filter((f) => f.kind === nextKind).length + 1;
  return `${prefix} ${String(count)}`;
}

export function extrudeOpFromDraft(draft: ExtrudeDraft): 'new-body' | 'join' | 'intersect' {
  if (draft.operation === 'intersect') return 'intersect';
  if (draft.operation === 'add') return 'join';
  return 'new-body';
}

export function buildReplacedExtrudeFeature(
  stored: ExtrudeFeature | CutFeature,
  draft: ExtrudeDraft,
  features: readonly Feature[],
): ExtrudeFeature | CutFeature {
  const profileIds =
    draft.regionMode === 'pick' && draft.profileIds ? [...draft.profileIds] : undefined;
  const curveIds =
    draft.pickFilter === 'curves' && draft.curveIds && draft.curveIds.length > 0
      ? [...draft.curveIds]
      : undefined;
  const base = {
    id: stored.id,
    name: swappedExtrudeCutName(
      stored.name,
      draft.operation === 'cut' ? 'cut' : 'extrude',
      features,
    ),
    suppressed: stored.suppressed,
    sketchId: draft.sketchId,
    profileId: null,
    ...(profileIds ? { profileIds } : {}),
    ...(curveIds ? { curveIds } : {}),
    distanceMm: draft.distanceMm,
    direction: draft.direction,
    ...(draft.thicknessMm !== undefined && draft.thicknessMm > 0
      ? { thicknessMm: draft.thicknessMm }
      : {}),
  };
  if (draft.operation === 'cut') {
    return { ...base, kind: 'cut', targetBodyIds: [...draft.targetBodyIds] };
  }
  const operation = extrudeOpFromDraft(draft);
  return {
    ...base,
    kind: 'extrude',
    operation,
    ...(operation === 'join' || operation === 'intersect'
      ? { targetBodyIds: [...draft.targetBodyIds] }
      : {}),
  };
}
