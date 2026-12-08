import { useCallback, useRef, useState } from 'react';
import {
  setActiveSketchCommand,
  updateFeatureCommand,
  type CutFeature,
  type ExtrudeDirection,
  type ExtrudeFeature,
  type Feature,
  type NodeId,
} from '@3da/core';
import type { ModelSelectionRef, ToolPreviewTone } from '@3da/render';
import { defaultIsoCamera } from '../../../features/view-cube/src/index';
import {
  applyExtrudeDraft,
  defaultExtrudeDraft,
  type ExtrudeDraft,
} from '../../../features/extrude/src/index';
import type { AppRuntime } from '../runtime';
import { sketchRegions } from './ghostProfilePick';
import type { BodyMeshView } from './rebuildController';
import type { RebuildController } from './rebuildController';

function selectedBodyIds(
  selected: readonly ModelSelectionRef[],
  meshes: readonly BodyMeshView[],
): NodeId[] {
  const ids: NodeId[] = [];
  for (const item of selected) {
    if (item.kind !== 'body') {
      continue;
    }
    const mesh = meshes.find((view) => view.handleId === item.handleId);
    if (mesh?.featureId) {
      ids.push(mesh.featureId);
    }
  }
  return ids;
}

/** Picked region ids when the draft extrudes a subset (ghost profile or SVG Pick), else undefined. */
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
 * feature will: only the picked ones in Pick/Curves mode, so the preview matches the result.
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

function previewFeature(next: ExtrudeDraft): Feature {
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

function draftFromFeature(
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

export type ExtrudeSessionDeps = {
  readonly runtime: AppRuntime;
  readonly rebuild: RebuildController;
  readonly features: readonly Feature[];
  readonly componentId: NodeId;
  readonly sketchId: NodeId | null;
  readonly hasExtrudeProfile: boolean;
  readonly hasBodyExcept: (featureId: NodeId | null) => boolean;
  readonly sketchHasProfile: (id: NodeId | null) => boolean;
  readonly meshes: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly kernelReady: boolean;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setAppMode: (mode: 'model') => void;
  readonly startKernel: () => void;
};

export type ExtrudeToolPreviewTone = ToolPreviewTone;

export type OpenExtrudeOptions = {
  readonly sketchId?: NodeId | undefined;
  readonly svgFileName?: string | undefined;
  readonly allRegionIds?: readonly NodeId[] | undefined;
  /** Open on a picked ghost sketch (mt-06): every closed profile picked, Profile field shown. */
  readonly ghostPick?: boolean | undefined;
};

export type ExtrudeSession = {
  readonly draft: ExtrudeDraft | null;
  readonly editingFeatureId: NodeId | null;
  readonly toolPreviewTone: ExtrudeToolPreviewTone | null;
  readonly selectedFeatureId: NodeId | null;
  readonly setSelectedFeatureId: (id: NodeId | null) => void;
  readonly openExtrude: (
    feature?: ExtrudeFeature | CutFeature,
    options?: OpenExtrudeOptions,
  ) => void;
  readonly updateDraft: (patch: Partial<ExtrudeDraft>) => void;
  readonly applyDraft: () => void;
  readonly cancelDraft: () => void;
};

/** True when the draft would not change the stored feature (re-editing unchanged values adds no undo step). */
export function draftMatchesFeature(draft: ExtrudeDraft, feature: Feature | undefined): boolean {
  if (!feature || (feature.kind !== 'extrude' && feature.kind !== 'cut')) {
    return false;
  }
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

/** Commits the draft; returns the feature id it now edits, or null when nothing was applied. */
function commitDraft(
  deps: ExtrudeSessionDeps,
  draft: ExtrudeDraft,
  editingFeatureId: NodeId | null,
): NodeId | null {
  if (!deps.sketchHasProfile(draft.sketchId)) {
    deps.showToast('Draw something before Extrude', 'warn');
    return null;
  }
  if (draft.regionMode === 'pick' && (draft.profileIds?.length ?? 0) === 0) {
    deps.showToast('Pick at least one region', 'warn');
    return null;
  }
  let featureId = editingFeatureId;
  try {
    if (editingFeatureId) {
      const stored = deps.features.find((feature) => feature.id === editingFeatureId);
      if (draftMatchesFeature(draft, stored)) {
        return editingFeatureId;
      }
      const patch: {
        distanceMm: number;
        direction: ExtrudeDirection;
        thicknessMm?: number;
        profileIds?: readonly NodeId[] | undefined;
        curveIds?: readonly NodeId[] | undefined;
        operation?: 'new-body' | 'join' | 'intersect';
        targetBodyIds?: readonly NodeId[];
      } = {
        distanceMm: draft.distanceMm,
        direction: draft.direction,
        thicknessMm: draft.thicknessMm ?? 0,
        profileIds:
          draft.regionMode === 'pick' && draft.profileIds ? [...draft.profileIds] : undefined,
        curveIds:
          draft.pickFilter === 'curves' && draft.curveIds && draft.curveIds.length > 0
            ? [...draft.curveIds]
            : undefined,
      };
      if (stored?.kind === 'extrude') {
        patch.operation =
          draft.operation === 'intersect'
            ? 'intersect'
            : draft.operation === 'add'
              ? 'join'
              : 'new-body';
      }
      if (
        draft.operation === 'cut' ||
        draft.operation === 'intersect' ||
        draft.operation === 'add'
      ) {
        patch.targetBodyIds = draft.targetBodyIds;
      }
      deps.runtime.store.dispatch(updateFeatureCommand(deps.componentId, editingFeatureId, patch));
    } else {
      const applied = applyExtrudeDraft(deps.runtime.store, draft, deps.runtime.nextId);
      if (applied === null) {
        deps.showToast('Extrude could not be applied', 'warn');
        return null;
      }
      featureId = applied.featureId;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Extrude could not be applied';
    deps.showToast(message, 'warn');
    return null;
  }
  deps.showToast('Extrude applied');
  return featureId;
}

function buildPreviewFeatures(
  features: readonly Feature[],
  editingFeatureId: NodeId | null,
  next: ExtrudeDraft,
): Feature[] {
  const temp = previewFeature(next);
  if (!editingFeatureId) {
    return [...features, temp];
  }
  return features.map((feature) =>
    feature.id === editingFeatureId ? { ...temp, id: feature.id, name: feature.name } : feature,
  );
}

function applyDraftPatch(
  current: ExtrudeDraft | null,
  patch: Partial<ExtrudeDraft>,
  hasOtherBody: boolean,
): ExtrudeDraft | null {
  if (current === null) {
    return null;
  }
  const merged: ExtrudeDraft = { ...current, ...patch };
  if (patch.thicknessMm !== undefined && patch.thicknessMm <= 0 && merged.operation === 'cut') {
    return { ...merged, operation: hasOtherBody ? 'add' : 'new' };
  }
  return merged;
}

function ghostSketchRegionIds(deps: ExtrudeSessionDeps, sketchId: NodeId): NodeId[] {
  return sketchRegions(deps.runtime.store.getDocument(), sketchId).map((r) => r.outer.id);
}

function defaultFilterForSketch(deps: ExtrudeSessionDeps, sketchId: NodeId): 'profiles' | 'curves' {
  return ghostSketchRegionIds(deps, sketchId).length > 0 ? 'profiles' : 'curves';
}

function resolveExtrudeOpenDraft(
  deps: ExtrudeSessionDeps,
  feature?: ExtrudeFeature | CutFeature,
  options?: OpenExtrudeOptions,
): ExtrudeDraft | null {
  const targetSketch = feature?.sketchId ?? options?.sketchId ?? deps.sketchId;
  if (targetSketch === null || !deps.sketchHasProfile(targetSketch)) {
    deps.showToast('Draw something before Extrude', 'warn');
    return null;
  }
  deps.startKernel();
  deps.runtime.toolManager.deactivate({ force: 'discard' });
  if (deps.runtime.store.getDocument().activeSketchId !== null) {
    deps.runtime.store.dispatch(setActiveSketchCommand(null));
  }
  deps.runtime.store.setCamera(defaultIsoCamera(deps.runtime.store.getCamera()));
  deps.setAppMode('model');
  if (feature) {
    const edited = draftFromFeature(feature, deps.selectedSolids, deps.meshes);
    if (!edited.pickFilter) {
      const regions = ghostSketchRegionIds(deps, edited.sketchId);
      return {
        ...edited,
        pickFilter: regions.length > 0 ? 'profiles' : 'curves',
        ...(regions.length > 0 ? { regionMode: 'all' as const, profileIds: regions } : {}),
      };
    }
    return edited;
  }
  const doc = deps.runtime.store.getDocument();
  const sketchNode = doc.nodes[targetSketch];
  const planeNode = sketchNode?.kind === 'sketch' ? doc.nodes[sketchNode.planeId] : undefined;
  const faceTarget =
    planeNode?.kind === 'plane' && planeNode.source.kind === 'face'
      ? [planeNode.source.featureId]
      : [];
  const manualTargets = selectedBodyIds(deps.selectedSolids, deps.meshes);
  const base = defaultExtrudeDraft(
    targetSketch,
    manualTargets.length > 0 ? manualTargets : faceTarget,
    deps.hasBodyExcept(null),
  );
  if (options?.ghostPick) {
    return {
      ...base,
      regionMode: 'pick',
      profileIds: ghostSketchRegionIds(deps, targetSketch),
      pickFilter: 'profiles',
      ghostPick: true,
    };
  }
  if (!options?.svgFileName) {
    const regions = ghostSketchRegionIds(deps, targetSketch);
    const pickFilter = regions.length > 0 ? 'profiles' : 'curves';
    return {
      ...base,
      pickFilter,
      ...(regions.length > 0 ? { regionMode: 'all' as const, profileIds: regions } : {}),
    };
  }
  return {
    ...base,
    regionMode: 'all',
    pickFilter: 'profiles',
    ...(options.allRegionIds ? { profileIds: [...options.allRegionIds] } : {}),
    svgFileName: options.svgFileName,
  };
}

function shouldClearExtrudePreview(deps: ExtrudeSessionDeps, next: ExtrudeDraft): boolean {
  if (!deps.sketchHasProfile(next.sketchId)) return true;
  if (next.regionMode === 'pick' && (next.profileIds?.length ?? 0) === 0) return true;
  return (
    next.pickFilter === 'curves' &&
    defaultFilterForSketch(deps, next.sketchId) === 'profiles' &&
    (next.curveIds?.length ?? 0) === 0
  );
}

export function useExtrudeSession(deps: ExtrudeSessionDeps): ExtrudeSession {
  const [draft, setDraft] = useState<ExtrudeDraft | null>(null);
  const draftRef = useRef<ExtrudeDraft | null>(null);
  const [editingFeatureId, setEditingFeatureId] = useState<NodeId | null>(null);
  const [selectedFeatureId, setSelectedFeatureId] = useState<NodeId | null>(null);

  const runPreview = useCallback(
    (next: ExtrudeDraft, editId: NodeId | null) => {
      if (shouldClearExtrudePreview(deps, next)) {
        deps.rebuild.clearPreview();
        return;
      }
      void deps.rebuild
        .preview(buildPreviewFeatures(deps.features, editId, next), 'preview')
        .catch(() => undefined);
      void deps.rebuild.toolPreview([toolPreviewFeature(next)], 'preview').catch(() => undefined);
    },
    [deps],
  );

  const openExtrude = useCallback(
    (feature?: ExtrudeFeature | CutFeature, options?: OpenExtrudeOptions) => {
      const next = resolveExtrudeOpenDraft(deps, feature, options);
      if (next === null) return;
      const editId = feature?.id ?? null;
      setEditingFeatureId(editId);
      draftRef.current = next;
      setDraft(next);
      runPreview(next, editId);
    },
    [deps, runPreview],
  );

  const updateDraft = useCallback(
    (patch: Partial<ExtrudeDraft>) => {
      const next = applyDraftPatch(draftRef.current, patch, deps.hasBodyExcept(editingFeatureId));
      if (next !== null) {
        draftRef.current = next;
        runPreview(next, editingFeatureId);
      }
      setDraft(next);
    },
    [deps, editingFeatureId, runPreview],
  );

  const applyDraft = useCallback(() => {
    const current = draftRef.current;
    if (current === null) {
      return;
    }
    const featureId = commitDraft(deps, current, editingFeatureId);
    if (featureId === null) {
      return;
    }
    // Owner decision 2026-12-05: OK / Enter commits, clears preview, closes panel, selects feature.
    deps.rebuild.clearPreview();
    draftRef.current = null;
    setDraft(null);
    setEditingFeatureId(null);
    setSelectedFeatureId(featureId);
  }, [deps, editingFeatureId]);

  const cancelDraft = useCallback(() => {
    deps.rebuild.clearPreview();
    draftRef.current = null;
    setDraft(null);
    setEditingFeatureId(null);
  }, [deps.rebuild]);

  const toolPreviewTone: ExtrudeToolPreviewTone | null =
    draft === null ? null : draft.operation === 'cut' ? 'remove' : 'add';

  return {
    draft,
    editingFeatureId,
    toolPreviewTone,
    selectedFeatureId,
    setSelectedFeatureId,
    openExtrude,
    updateDraft,
    applyDraft,
    cancelDraft,
  };
}
