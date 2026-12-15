import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addNodeCommand,
  replaceFeatureCommand,
  setActiveSketchCommand,
  updateFeatureCommand,
  type BodyNode,
  type CutFeature,
  type ExtrudeDirection,
  type ExtrudeFeature,
  type Feature,
  type FeatureHostContext,
  type HostBodyMeshView,
  type ModelSelectionRef,
  type NodeId,
  type ToolPreviewTone,
} from '@3da/core';
import {
  applyAllVisibleExtrudeDrafts,
  applyExtrudeDraft,
  defaultExtrudeDraft,
  type ExtrudeDraft,
} from './applyExtrude';
import {
  buildExtrudePreviewFeatures,
  buildExtrudeToolPreviewFeatures,
  buildReplacedExtrudeFeature,
  draftFromFeature,
  draftMatchesFeature,
  extrudeOpFromDraft,
  selectedBodyIds,
} from './extrudeSessionPreview';

export type ExtrudeSessionAdapters = {
  readonly resolveTargetBody: (
    rawDraft: ExtrudeDraft,
    editingFeatureId: NodeId | null,
  ) => ExtrudeDraft;
  readonly resolveIntoBodyCutDirection: (draft: ExtrudeDraft) => ExtrudeDirection | null;
  readonly ghostRegionIds: (sketchId: NodeId) => NodeId[];
  readonly resolveSelectedSketchId: () => NodeId | null;
  readonly friendlyFailureMessage: (failure: string) => string;
  readonly reportFailure: (message: string, label: string) => void;
  readonly clearFailure: () => void;
};

export type ExtrudeFeatureSessionDeps = {
  readonly host: FeatureHostContext;
  readonly features: readonly Feature[];
  readonly componentId: NodeId;
  readonly sketchId: NodeId | null;
  readonly visibleExtrudableSketchIds: readonly NodeId[];
  readonly hasExtrudeProfile: boolean;
  readonly hasBodyExcept: (featureId: NodeId | null) => boolean;
  readonly sketchHasProfile: (id: NodeId | null) => boolean;
  readonly meshes: readonly HostBodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly kernelReady: boolean;
  readonly adapters: ExtrudeSessionAdapters;
};

export type ExtrudeToolPreviewTone = ToolPreviewTone;

export type OpenExtrudeOptions = {
  readonly sketchId?: NodeId | undefined;
  readonly svgFileName?: string | undefined;
  readonly allRegionIds?: readonly NodeId[] | undefined;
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

function ensureNewBodyNodeCmd(deps: ExtrudeFeatureSessionDeps, featureId: NodeId, name: string) {
  const doc = deps.host.document.getDocument();
  const exists = Object.values(doc.nodes).some(
    (n) => n.kind === 'body' && n.sourceFeatureId === featureId,
  );
  if (exists) return [];
  const body: BodyNode = {
    id: deps.host.document.nextId(),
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
  deps: ExtrudeFeatureSessionDeps,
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
    deps.host.document.store.dispatchBatch(`Update ${stored.name}`, cmds);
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
  if (stored?.kind === 'extrude') patch.operation = extrudeOpFromDraft(draft);
  if (draft.operation === 'cut' || draft.operation === 'intersect' || draft.operation === 'add') {
    patch.targetBodyIds = draft.targetBodyIds;
  }
  const updateCmd = updateFeatureCommand(deps.componentId, editingFeatureId, patch);
  if (newBodyCmd.length > 0) {
    deps.host.document.store.dispatchBatch(`Update ${stored?.name ?? 'Extrude'}`, [
      updateCmd,
      ...newBodyCmd,
    ]);
  } else {
    deps.host.document.store.dispatch(updateCmd);
  }
  return editingFeatureId;
}

function commitDraft(
  deps: ExtrudeFeatureSessionDeps,
  rawDraft: ExtrudeDraft,
  editingFeatureId: NodeId | null,
): NodeId | null {
  const draft = deps.adapters.resolveTargetBody(rawDraft, editingFeatureId);
  if (!deps.sketchHasProfile(draft.sketchId)) {
    deps.host.toast.show('Draw something before Extrude', 'warn');
    return null;
  }
  if (
    !draft.allVisibleSketches &&
    draft.regionMode === 'pick' &&
    (draft.profileIds?.length ?? 0) === 0
  ) {
    deps.host.toast.show('Pick at least one region', 'warn');
    return null;
  }
  try {
    let featureId: NodeId | null = null;
    if (editingFeatureId) {
      featureId = updateExistingExtrude(deps, draft, editingFeatureId);
    } else if (draft.allVisibleSketches && deps.visibleExtrudableSketchIds.length > 1) {
      const applied = applyAllVisibleExtrudeDrafts(
        deps.host.document.store,
        draft,
        deps.visibleExtrudableSketchIds,
        deps.host.document.nextId,
      );
      featureId = applied?.featureIds[applied.featureIds.length - 1] ?? null;
    } else {
      featureId =
        applyExtrudeDraft(deps.host.document.store, draft, deps.host.document.nextId)?.featureId ??
        null;
    }
    if (featureId === null) {
      deps.host.toast.show('Extrude could not be applied', 'warn');
      return null;
    }
    deps.host.toast.show('Extrude applied');
    return featureId;
  } catch (error) {
    deps.host.toast.show(
      error instanceof Error ? error.message : 'Extrude could not be applied',
      'warn',
    );
    return null;
  }
}

function applyDraftPatch(
  current: ExtrudeDraft | null,
  patch: Partial<ExtrudeDraft>,
  hasOtherBody: boolean,
  deps: ExtrudeFeatureSessionDeps,
): ExtrudeDraft | null {
  if (current === null) return null;
  let merged: ExtrudeDraft = { ...current, ...patch };
  if (patch.operation === 'cut' && current.operation !== 'cut' && patch.direction === undefined) {
    const dir = deps.adapters.resolveIntoBodyCutDirection(merged);
    if (dir) merged = { ...merged, direction: dir };
  }
  if (patch.thicknessMm !== undefined && patch.thicknessMm <= 0 && merged.operation === 'cut') {
    return { ...merged, operation: hasOtherBody ? 'add' : 'new' };
  }
  return merged;
}

function defaultFilterForSketch(
  deps: ExtrudeFeatureSessionDeps,
  sketchId: NodeId,
): 'profiles' | 'curves' {
  return deps.adapters.ghostRegionIds(sketchId).length > 0 ? 'profiles' : 'curves';
}

function buildNewExtrudeDraft(
  deps: ExtrudeFeatureSessionDeps,
  targetSketch: NodeId,
  options?: OpenExtrudeOptions,
): ExtrudeDraft {
  const doc = deps.host.document.getDocument();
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
      profileIds: deps.adapters.ghostRegionIds(targetSketch),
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
  const regions = deps.adapters.ghostRegionIds(targetSketch);
  return {
    ...base,
    pickFilter: regions.length > 0 ? 'profiles' : 'curves',
    ...(regions.length > 0 ? { regionMode: 'all' as const, profileIds: regions } : {}),
  };
}

function resolveExtrudeOpenDraft(
  deps: ExtrudeFeatureSessionDeps,
  feature?: ExtrudeFeature | CutFeature,
  options?: OpenExtrudeOptions,
): ExtrudeDraft | null {
  const selectedPartSketchId = deps.adapters.resolveSelectedSketchId();
  const targetSketch =
    feature?.sketchId ??
    options?.sketchId ??
    selectedPartSketchId ??
    deps.sketchId ??
    deps.visibleExtrudableSketchIds[0] ??
    null;
  if (targetSketch === null || !deps.sketchHasProfile(targetSketch)) {
    deps.host.toast.show('Draw something before Extrude', 'warn');
    return null;
  }
  deps.host.kernel.startKernel();
  deps.host.document.toolManager.deactivate({ force: 'discard' });
  if (deps.host.document.getDocument().activeSketchId !== null) {
    deps.host.document.store.applyTransient(setActiveSketchCommand(null));
  }
  deps.host.viewport.setIsoCamera();
  deps.host.viewport.setAppMode('model');
  if (feature) {
    const edited = draftFromFeature(feature, deps.selectedSolids, deps.meshes);
    if (!edited.pickFilter) {
      const regions = deps.adapters.ghostRegionIds(edited.sketchId);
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
          ...(deps.adapters.ghostRegionIds(selectedPartSketchId).length > 0
            ? { ghostPick: true as const }
            : {}),
        };
  return buildNewExtrudeDraft(deps, targetSketch, effectiveOptions);
}

function shouldClearExtrudePreview(deps: ExtrudeFeatureSessionDeps, next: ExtrudeDraft): boolean {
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
  deps: ExtrudeFeatureSessionDeps,
  next: ExtrudeDraft,
  editId: NodeId | null,
): void {
  if (shouldClearExtrudePreview(deps, next)) {
    deps.host.kernel.clearPreview();
    return;
  }
  void deps.host.kernel
    .preview(
      buildExtrudePreviewFeatures(deps.features, editId, next, deps.visibleExtrudableSketchIds),
      'preview',
    )
    .catch(() => undefined);
  void deps.host.kernel
    .toolPreview(
      buildExtrudeToolPreviewFeatures(editId, next, deps.visibleExtrudableSketchIds),
      'preview',
    )
    .catch(() => undefined);
}

function tryCommitExtrude(
  deps: ExtrudeFeatureSessionDeps,
  draft: ExtrudeDraft,
  editingFeatureId: NodeId | null,
): NodeId | null {
  const failure = shouldClearExtrudePreview(deps, draft)
    ? null
    : deps.host.kernel.getPreviewError();
  if (failure !== null) {
    deps.adapters.reportFailure(
      deps.adapters.friendlyFailureMessage(failure),
      draft.operation === 'cut' ? 'Cut' : 'Extrude',
    );
    return null;
  }
  const featureId = commitDraft(deps, draft, editingFeatureId);
  if (featureId !== null) deps.adapters.clearFailure();
  return featureId;
}

function useRefreshExtrudePreview(
  deps: ExtrudeFeatureSessionDeps,
  draftRef: { readonly current: ExtrudeDraft | null },
  editingFeatureId: NodeId | null,
): void {
  useEffect(() => {
    return deps.host.document.store.on('change', (event) => {
      if (event.source === 'transient') return;
      if (/^(Extrude|Cut|Update Extrude|Update Cut)/.test(event.label)) return;
      const current = draftRef.current;
      if (!current) return;
      runExtrudePreview(deps, current, editingFeatureId);
    });
  }, [deps, draftRef, editingFeatureId]);
}

/** Feature-owned Extrude/Cut session consuming `FeatureHostContext`. */
export function useExtrudeFeatureSession(deps: ExtrudeFeatureSessionDeps): ExtrudeSession {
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
    deps.host.picking.clearPickedGhosts();
    deps.host.kernel.clearPreview();
    draftRef.current = null;
    setDraft(null);
    setEditingFeatureId(null);
    setSelectedFeatureId(featureId);
  }, [deps, editingFeatureId]);

  const cancelDraft = useCallback(() => {
    deps.adapters.clearFailure();
    deps.host.kernel.clearPreview();
    draftRef.current = null;
    setDraft(null);
    setEditingFeatureId(null);
  }, [deps.adapters, deps.host.kernel]);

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
