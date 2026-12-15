import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addNodeCommand,
  isFeatureEnabled,
  replaceFeatureCommand,
  setActiveSketchCommand,
  updateFeatureCommand,
  type BodyNode,
  type CutFeature,
  type ExtrudeDirection,
  type ExtrudeFeature,
  type Feature,
  type NodeId,
} from '@3da/core';
import type { ModelSelectionRef, ToolPreviewTone } from '@3da/render';
import { defaultIsoCamera } from '../../../features/view-cube/src/index';
import {
  applyAllVisibleExtrudeDrafts,
  applyExtrudeDraft,
  defaultExtrudeDraft,
  type ExtrudeDraft,
} from '../../../features/extrude/src/index';
import { clearRebuildFailureReport, reportRebuildFailure } from '../errors/errorsBus';
import type { AppRuntime } from '../runtime';
import { resolvePlaneNodeFrame } from '../sketchProjection';
import { cutDirectionIntoBody, defaultTargetMeshes, friendlyRebuildMessage } from './cutDirection';
import { resolveExtrudeDraftTargetBody } from './extrudeSketchOptions';
import { sketchRegions } from './ghostProfilePick';
import { resolveSelectedPartSketchId } from './partSketchInput';
import type { BodyMeshView, RebuildController } from './rebuildController';
import {
  buildExtrudePreviewFeatures,
  buildExtrudeToolPreviewFeatures,
  buildReplacedExtrudeFeature,
  draftFromFeature,
  draftMatchesFeature,
  extrudeOpFromDraft,
  selectedBodyIds,
  toolPreviewFeature,
} from './extrudeSessionPreview';

export { draftMatchesFeature, toolPreviewFeature };

export type ExtrudeSessionDeps = {
  readonly runtime: AppRuntime;
  readonly rebuild: RebuildController;
  readonly features: readonly Feature[];
  readonly componentId: NodeId;
  readonly sketchId: NodeId | null;
  readonly visibleExtrudableSketchIds: readonly NodeId[];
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

function ensureNewBodyNodeCmd(deps: ExtrudeSessionDeps, featureId: NodeId, name: string) {
  const doc = deps.runtime.store.getDocument();
  const exists = Object.values(doc.nodes).some(
    (n) => n.kind === 'body' && n.sourceFeatureId === featureId,
  );
  if (exists) return [];
  const body: BodyNode = {
    id: deps.runtime.nextId(),
    kind: 'body',
    name,
    parentId: deps.componentId,
    visible: true,
    locked: false,
    sourceFeatureId: featureId,
  };
  return [addNodeCommand(body)];
}

function updateExistingExtrude(
  deps: ExtrudeSessionDeps,
  draft: ExtrudeDraft,
  editingFeatureId: NodeId,
): NodeId {
  const stored = deps.features.find((feature) => feature.id === editingFeatureId);
  if (draftMatchesFeature(draft, stored)) return editingFeatureId;
  const newBodyCmd =
    draft.operation === 'new'
      ? ensureNewBodyNodeCmd(deps, editingFeatureId, stored?.name ?? 'Extrude')
      : [];
  if (
    stored &&
    (stored.kind === 'extrude' || stored.kind === 'cut') &&
    (draft.operation === 'cut') !== (stored.kind === 'cut')
  ) {
    const nextFeature = buildReplacedExtrudeFeature(stored, draft, deps.features);
    const cmds = [
      replaceFeatureCommand(deps.componentId, editingFeatureId, nextFeature),
      ...newBodyCmd,
    ];
    deps.runtime.store.dispatchBatch(`Update ${stored.name}`, cmds);
    return editingFeatureId;
  }
  const patch: {
    sketchId: NodeId;
    distanceMm: number;
    direction: ExtrudeDirection;
    thicknessMm?: number;
    profileIds?: readonly NodeId[] | undefined;
    curveIds?: readonly NodeId[] | undefined;
    operation?: 'new-body' | 'join' | 'intersect';
    targetBodyIds?: readonly NodeId[];
  } = {
    sketchId: draft.sketchId,
    distanceMm: draft.distanceMm,
    direction: draft.direction,
    thicknessMm: draft.thicknessMm ?? 0,
    profileIds: draft.regionMode === 'pick' && draft.profileIds ? [...draft.profileIds] : undefined,
    curveIds:
      draft.pickFilter === 'curves' && draft.curveIds && draft.curveIds.length > 0
        ? [...draft.curveIds]
        : undefined,
  };
  if (stored?.kind === 'extrude') {
    patch.operation = extrudeOpFromDraft(draft);
  }
  if (draft.operation === 'cut' || draft.operation === 'intersect' || draft.operation === 'add') {
    patch.targetBodyIds = draft.targetBodyIds;
  }
  const updateCmd = updateFeatureCommand(deps.componentId, editingFeatureId, patch);
  if (newBodyCmd.length > 0) {
    deps.runtime.store.dispatchBatch(`Update ${stored?.name ?? 'Extrude'}`, [
      updateCmd,
      ...newBodyCmd,
    ]);
  } else {
    deps.runtime.store.dispatch(updateCmd);
  }
  return editingFeatureId;
}

function commitDraft(
  deps: ExtrudeSessionDeps,
  rawDraft: ExtrudeDraft,
  editingFeatureId: NodeId | null,
): NodeId | null {
  const draft = resolveExtrudeDraftTargetBody({
    doc: deps.runtime.store.getDocument(),
    features: deps.features,
    meshes: deps.meshes,
    draft: rawDraft,
    editingFeatureId,
  });
  if (!deps.sketchHasProfile(draft.sketchId)) {
    deps.showToast('Draw something before Extrude', 'warn');
    return null;
  }
  if (
    !draft.allVisibleSketches &&
    draft.regionMode === 'pick' &&
    (draft.profileIds?.length ?? 0) === 0
  ) {
    deps.showToast('Pick at least one region', 'warn');
    return null;
  }
  try {
    let featureId: NodeId | null = null;
    if (editingFeatureId) {
      featureId = updateExistingExtrude(deps, draft, editingFeatureId);
    } else if (draft.allVisibleSketches && deps.visibleExtrudableSketchIds.length > 1) {
      const applied = applyAllVisibleExtrudeDrafts(
        deps.runtime.store,
        draft,
        deps.visibleExtrudableSketchIds,
        deps.runtime.nextId,
      );
      featureId = applied?.featureIds[applied.featureIds.length - 1] ?? null;
    } else {
      featureId =
        applyExtrudeDraft(deps.runtime.store, draft, deps.runtime.nextId)?.featureId ?? null;
    }
    if (featureId === null) {
      deps.showToast('Extrude could not be applied', 'warn');
      return null;
    }
    deps.showToast('Extrude applied');
    return featureId;
  } catch (error) {
    deps.showToast(error instanceof Error ? error.message : 'Extrude could not be applied', 'warn');
    return null;
  }
}

/** One-sided Cut defaults to running INTO the target body (not out of the sketch face). */
function intoBodyCutPatch(
  deps: ExtrudeSessionDeps,
  merged: ExtrudeDraft,
): Pick<ExtrudeDraft, 'direction'> | null {
  if (merged.direction === 'symmetric') return null;
  const doc = deps.runtime.store.getDocument();
  const sketch = doc.nodes[merged.sketchId];
  if (sketch?.kind !== 'sketch') return null;
  const frame = resolvePlaneNodeFrame(doc, sketch.planeId);
  const targets = defaultTargetMeshes(deps.meshes, merged.targetBodyIds);
  return { direction: cutDirectionIntoBody(frame, targets) };
}

function applyDraftPatch(
  current: ExtrudeDraft | null,
  patch: Partial<ExtrudeDraft>,
  hasOtherBody: boolean,
  deps: ExtrudeSessionDeps,
): ExtrudeDraft | null {
  if (current === null) return null;
  let merged: ExtrudeDraft = { ...current, ...patch };
  if (patch.operation === 'cut' && current.operation !== 'cut' && patch.direction === undefined) {
    merged = { ...merged, ...(intoBodyCutPatch(deps, merged) ?? {}) };
  }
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

function buildNewExtrudeDraft(
  deps: ExtrudeSessionDeps,
  targetSketch: NodeId,
  options?: OpenExtrudeOptions,
): ExtrudeDraft {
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
  if (options?.svgFileName) {
    return {
      ...base,
      regionMode: 'all',
      pickFilter: 'profiles',
      ...(options.allRegionIds ? { profileIds: [...options.allRegionIds] } : {}),
      svgFileName: options.svgFileName,
    };
  }
  if (
    !options?.sketchId &&
    doc.activeSketchId === null &&
    deps.visibleExtrudableSketchIds.length >= 2
  ) {
    return {
      ...base,
      allVisibleSketches: true,
      sketchId: deps.visibleExtrudableSketchIds[0] ?? targetSketch,
      pickFilter: 'profiles',
      regionMode: 'all',
    };
  }
  const regions = ghostSketchRegionIds(deps, targetSketch);
  return {
    ...base,
    pickFilter: regions.length > 0 ? 'profiles' : 'curves',
    ...(regions.length > 0 ? { regionMode: 'all' as const, profileIds: regions } : {}),
  };
}

function resolveExtrudeOpenDraft(
  deps: ExtrudeSessionDeps,
  feature?: ExtrudeFeature | CutFeature,
  options?: OpenExtrudeOptions,
): ExtrudeDraft | null {
  const doc = deps.runtime.store.getDocument();
  const selectedPartSketchId = resolveSelectedPartSketchId({
    doc,
    selectedSolids: deps.selectedSolids,
    pickedSketchIds: deps.runtime.pickState.getSnapshot().pickedSketchIds,
  });
  const targetSketch =
    feature?.sketchId ??
    options?.sketchId ??
    selectedPartSketchId ??
    deps.sketchId ??
    deps.visibleExtrudableSketchIds[0] ??
    null;
  if (targetSketch === null || !deps.sketchHasProfile(targetSketch)) {
    deps.showToast('Draw something before Extrude', 'warn');
    return null;
  }
  deps.startKernel();
  deps.runtime.toolManager.deactivate({ force: 'discard' });
  if (deps.runtime.store.getDocument().activeSketchId !== null) {
    deps.runtime.store.applyTransient(setActiveSketchCommand(null));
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
  const effectiveOptions =
    options?.sketchId || !selectedPartSketchId
      ? options
      : {
          ...options,
          sketchId: selectedPartSketchId,
          ...(ghostSketchRegionIds(deps, selectedPartSketchId).length > 0
            ? { ghostPick: true as const }
            : {}),
        };
  return buildNewExtrudeDraft(deps, targetSketch, effectiveOptions);
}

function shouldClearExtrudePreview(deps: ExtrudeSessionDeps, next: ExtrudeDraft): boolean {
  if (next.allVisibleSketches && deps.visibleExtrudableSketchIds.length > 1) return false;
  if (!deps.sketchHasProfile(next.sketchId)) return true;
  if (next.regionMode === 'pick' && (next.profileIds?.length ?? 0) === 0) return true;
  return (
    next.pickFilter === 'curves' &&
    defaultFilterForSketch(deps, next.sketchId) === 'profiles' &&
    (next.curveIds?.length ?? 0) === 0
  );
}

function runExtrudePreview(
  deps: ExtrudeSessionDeps,
  next: ExtrudeDraft,
  editId: NodeId | null,
): void {
  if (shouldClearExtrudePreview(deps, next)) {
    deps.rebuild.clearPreview();
    return;
  }
  void deps.rebuild
    .preview(
      buildExtrudePreviewFeatures(deps.features, editId, next, deps.visibleExtrudableSketchIds),
      'preview',
    )
    .catch(() => undefined);
  void deps.rebuild
    .toolPreview(
      buildExtrudeToolPreviewFeatures(editId, next, deps.visibleExtrudableSketchIds),
      'preview',
    )
    .catch(() => undefined);
}

/**
 * OK is the only place a failing build is reported (2026-12-08): when the live preview of this
 * draft failed, show "Rebuild failed" now, keep the panel and the preview, and add nothing.
 * Returns the committed feature id, or null when nothing was added.
 */
function tryCommitExtrude(
  deps: ExtrudeSessionDeps,
  draft: ExtrudeDraft,
  editingFeatureId: NodeId | null,
): NodeId | null {
  const failure = shouldClearExtrudePreview(deps, draft) ? null : deps.rebuild.getPreviewError();
  if (failure !== null) {
    reportRebuildFailure(
      friendlyRebuildMessage(failure),
      draft.operation === 'cut' ? 'Cut' : 'Extrude',
    );
    return null;
  }
  const featureId = commitDraft(deps, draft, editingFeatureId);
  if (featureId !== null) clearRebuildFailureReport();
  return featureId;
}

function useRefreshExtrudePreview(
  deps: ExtrudeSessionDeps,
  draftRef: { readonly current: ExtrudeDraft | null },
  editingFeatureId: NodeId | null,
): void {
  useEffect(() => {
    return deps.runtime.store.on('change', (event) => {
      if (event.source === 'transient') return;
      if (/^(Extrude|Cut|Update Extrude|Update Cut)/.test(event.label)) return;
      const current = draftRef.current;
      if (!current) return;
      runExtrudePreview(deps, current, editingFeatureId);
    });
  }, [deps, draftRef, editingFeatureId]);
}

export function useExtrudeSession(deps: ExtrudeSessionDeps): ExtrudeSession {
  const [draft, setDraft] = useState<ExtrudeDraft | null>(null);
  const draftRef = useRef<ExtrudeDraft | null>(null);
  const [editingFeatureId, setEditingFeatureId] = useState<NodeId | null>(null);
  const [selectedFeatureId, setSelectedFeatureId] = useState<NodeId | null>(null);

  const runPreview = useCallback(
    (next: ExtrudeDraft, editId: NodeId | null) => {
      runExtrudePreview(deps, next, editId);
    },
    [deps],
  );
  useRefreshExtrudePreview(deps, draftRef, editingFeatureId);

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
      const next = applyDraftPatch(
        draftRef.current,
        patch,
        deps.hasBodyExcept(editingFeatureId),
        deps,
      );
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
    if (current === null) return;
    const featureId = tryCommitExtrude(deps, current, editingFeatureId);
    if (featureId === null) return;
    if (isFeatureEnabled('partSketchInputs')) {
      deps.runtime.pickState.clearPicked();
    }
    // Owner decision 2026-12-05: OK / Enter commits, clears preview, closes panel, selects feature.
    deps.rebuild.clearPreview();
    draftRef.current = null;
    setDraft(null);
    setEditingFeatureId(null);
    setSelectedFeatureId(featureId);
  }, [deps, editingFeatureId]);

  const cancelDraft = useCallback(() => {
    clearRebuildFailureReport();
    deps.rebuild.clearPreview();
    draftRef.current = null;
    setDraft(null);
    setEditingFeatureId(null);
  }, [deps.rebuild]);

  return {
    draft,
    editingFeatureId,
    toolPreviewTone: draft === null ? null : draft.operation === 'cut' ? 'remove' : 'add',
    selectedFeatureId,
    setSelectedFeatureId,
    openExtrude,
    updateDraft,
    applyDraft,
    cancelDraft,
  };
}
