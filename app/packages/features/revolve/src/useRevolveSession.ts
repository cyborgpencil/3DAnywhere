import { useCallback, useRef, useState, type ComponentProps, type ReactElement } from 'react';
import {
  setActiveSketchCommand,
  updateFeatureCommand,
  type Feature,
  type FeatureHostContext,
  type HostBodyMeshView,
  type ModelSelectionRef,
  type NodeId,
  type ProjectDocument,
  type RevolveFeature,
} from '@3da/core';
import type { NumberPadKey } from '@3da/ui';
import type { RevolveDraft } from './index';
import {
  buildRevolvePanelCallbacks,
  buildRevolvePreviewList,
  computeRevolvePanelState,
  revolveDraftMatchesFeature,
  revolveSelectionProps,
  revolveToolPreviewFeature,
  revolveToolPreviewTone,
  selectedRevolveBodyIds,
  type RevolveFeatureApi,
} from './revolveSessionHelpers';

export type RevolvePanelProps = ComponentProps<RevolveFeatureApi['RevolvePanel']>;

export type RevolveFeatureBridge = {
  readonly load: () => Promise<RevolveFeatureApi>;
  readonly getLoaded: () => RevolveFeatureApi | null;
  readonly renderPanel: (props: RevolvePanelProps) => ReactElement;
};

export type RevolvePadBindings = {
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly padInvalid: boolean;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: 'revolve-angle' | 'revolve-angle2') => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApplyWithPad: () => void;
  readonly onCancelWithPad: () => void;
};

export type RevolveFeatureSessionDeps = {
  readonly host: FeatureHostContext;
  readonly doc: ProjectDocument;
  readonly features: readonly Feature[];
  readonly componentId: NodeId;
  readonly hasRevolveProfile: boolean;
  readonly hasBodyExcept: (featureId: NodeId | null) => boolean;
  readonly meshes: readonly HostBodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly kernelError: string | null;
  readonly onRetryKernel: () => void;
  readonly setSelectedFeatureId: (id: NodeId | null) => void;
  readonly onBeforeOpen: () => void;
  readonly resolveSelectedSketchId: () => NodeId | null;
  readonly formatGhostAxisLabel: (sketchName: string, axisLabel: string) => string;
  readonly featureBridge: RevolveFeatureBridge;
};

/** Opens on a ghost sketch picked in Select (frame mt-12): every closed profile of it is on. */
export type RevolveOpenOptions = { readonly sketchId: NodeId; readonly ghostPick: true };

function commitRevolveDraft(
  deps: RevolveFeatureSessionDeps,
  mod: RevolveFeatureApi,
  draft: RevolveDraft,
  editingFeatureId: NodeId | null,
  clear: () => void,
): void {
  const valid = mod.validateRevolveDraft(deps.doc, draft, deps.hasBodyExcept(editingFeatureId));
  if (!valid.ok) {
    deps.host.toast.show(valid.reason, 'warn');
    return;
  }
  try {
    if (editingFeatureId) {
      if (draft.sketchId === null || draft.axis === null) return;
      const stored = deps.features.find((f) => f.id === editingFeatureId);
      if (revolveDraftMatchesFeature(draft, stored)) {
        deps.setSelectedFeatureId(editingFeatureId);
        clear();
        deps.host.toast.show('Revolve applied');
        return;
      }
      deps.host.document.store.dispatch(
        updateFeatureCommand(deps.componentId, editingFeatureId, {
          sketchId: draft.sketchId,
          profileId: draft.profileId,
          profileIds: draft.profileIds ? [...draft.profileIds] : undefined,
          axis: draft.axis,
          angleMode: draft.angleMode,
          angleDeg: draft.angleMode === 'full' ? 360 : draft.angleDeg,
          angle2Deg: draft.angleMode === 'two-sides' ? draft.angle2Deg : undefined,
          flip: draft.flip,
          operation: draft.operation,
          ...(draft.operation !== 'new-body' ? { targetBodyIds: draft.targetBodyIds } : {}),
        }),
      );
      deps.setSelectedFeatureId(editingFeatureId);
    } else {
      const applied = mod.applyRevolveDraft(
        deps.host.document.store,
        draft,
        deps.host.document.nextId,
      );
      if (applied === null) {
        deps.host.toast.show('Revolve could not be applied', 'warn');
        return;
      }
      deps.setSelectedFeatureId(applied.featureId);
    }
  } catch (error) {
    deps.host.toast.show(
      error instanceof Error ? error.message : 'Revolve could not be applied',
      'warn',
    );
    return;
  }
  clear();
  deps.host.toast.show('Revolve applied');
}

function buildPanelElement(args: {
  readonly deps: RevolveFeatureSessionDeps;
  readonly mod: RevolveFeatureApi;
  readonly draft: RevolveDraft;
  readonly editingFeatureId: NodeId | null;
  readonly pad: RevolvePadBindings;
  readonly canApply: boolean;
  readonly updateDraft: (patch: Partial<RevolveDraft>) => void;
}): ReactElement {
  const { deps, mod, draft, editingFeatureId, pad, canApply, updateDraft } = args;
  const st = computeRevolvePanelState({
    doc: deps.doc,
    features: deps.features,
    componentId: deps.componentId,
    hasBodyExcept: deps.hasBodyExcept,
    mod,
    draft,
    editingFeatureId,
    formatGhostAxisLabel: deps.formatGhostAxisLabel,
  });
  const cbs = buildRevolvePanelCallbacks({ doc: deps.doc, mod, draft, st, updateDraft });
  const selProps = revolveSelectionProps({
    doc: deps.doc,
    mod,
    draft,
    editingFeatureId,
    candidates: st.candidates,
    updateDraft,
  });
  const axisNodes = Object.values(deps.doc.nodes)
    .filter((n) => n.kind === 'axis' && n.parentId === deps.doc.activeComponentId)
    .map((n) => ({ id: n.id, name: n.name }));
  return deps.featureBridge.renderPanel({
    draft,
    ...selProps,
    contextLabel: st.contextLabel,
    featureLabel: st.featureLabel,
    profileLabel: st.currentCand ? st.currentCand.sketchName : null,
    profileSubLabel: st.currentCand
      ? draft.profileIds
        ? `${String(draft.profileIds.length)} of ${String(st.currentCand.profileCount)}`
        : `${String(st.currentCand.profileCount)} picked`
      : null,
    canPickProfile: st.candidates.length > 0,
    axisLines: st.axisLines,
    axisNodes,
    baseAxes: st.baseAxes,
    hasExistingBody: st.hasExistingBody,
    estimatedVolumeMm3: st.validation.ok ? st.validation.estimatedVolumeMm3 : null,
    previewVolumeMm3: null,
    validationError: st.validation.ok ? null : st.validation.reason,
    previewError: null,
    planeSummary: st.currentCand
      ? `${st.currentCand.sketchName} on ${st.currentCand.planeLabel}`
      : '',
    nextBodyName: st.featureLabel,
    editingFieldKey: pad.editingFieldKey,
    editingBuffer: pad.editingBuffer,
    canApply: canApply && !pad.padInvalid,
    engineStatus: deps.kernelStatus,
    engineError: deps.kernelError,
    onRetryEngine: deps.onRetryKernel,
    showKeypadButton: pad.showKeypadButton,
    padVisible: pad.padVisible,
    onTogglePad: pad.onTogglePad,
    onOpenField: pad.onOpenField,
    onPadKey: pad.onPadKey,
    onPadNext: pad.onPadNext,
    onPadDone: pad.onPadDone,
    ...cbs,
    onApply: pad.onApplyWithPad,
    onCancel: pad.onCancelWithPad,
  });
}

function resolveOpenDraft(
  deps: RevolveFeatureSessionDeps,
  mod: RevolveFeatureApi,
  feature?: RevolveFeature,
  options?: RevolveOpenOptions,
): RevolveDraft | null {
  const selectedSketchId = deps.resolveSelectedSketchId();
  const targetSketch =
    feature?.sketchId ??
    options?.sketchId ??
    selectedSketchId ??
    mod.findSketchForRevolve(deps.doc, deps.doc.activeSketchId);
  if (targetSketch === null) {
    deps.host.toast.show('Draw a closed profile before Revolve', 'warn');
    return null;
  }
  deps.onBeforeOpen();
  deps.host.kernel.startKernel();
  deps.host.document.toolManager.deactivate({ force: 'discard' });
  if (deps.host.document.getDocument().activeSketchId !== null) {
    deps.host.document.store.applyTransient(setActiveSketchCommand(null));
  }
  deps.host.viewport.setIsoCamera();
  deps.host.viewport.setAppMode('model');
  const targetIds = selectedRevolveBodyIds(deps.selectedSolids, deps.meshes);
  if (feature) return mod.draftFromRevolveFeature(feature, targetIds);
  const base = mod.defaultRevolveDraft(deps.doc, targetSketch, targetIds);
  if (!options) return base;
  const regions = mod
    .listRevolveSketchCandidates(deps.doc)
    .find((c) => c.sketchId === targetSketch);
  return { ...base, profileIds: (regions?.regions ?? []).map((r) => r.outer.id), ghostPick: true };
}

function useRevolveOpeners(
  deps: RevolveFeatureSessionDeps,
  draftRef: { current: RevolveDraft | null },
  setDraft: (next: RevolveDraft | null) => void,
  setEditingFeatureId: (id: NodeId | null) => void,
) {
  const runPreview = useCallback(
    (mod: RevolveFeatureApi, next: RevolveDraft, editId: NodeId | null) => {
      const valid = mod.validateRevolveDraft(deps.doc, next, deps.hasBodyExcept(editId));
      const previewFeature = valid.ok ? mod.buildRevolvePreviewFeature(next) : null;
      const toolFeature = valid.ok ? revolveToolPreviewFeature(next) : null;
      if (!previewFeature || !toolFeature) {
        deps.host.kernel.clearPreview();
        return;
      }
      void deps.host.kernel
        .preview(buildRevolvePreviewList(deps.features, editId, previewFeature), 'preview')
        .catch(() => undefined);
      void deps.host.kernel.toolPreview([toolFeature], 'preview').catch(() => undefined);
    },
    [deps],
  );
  const openWithModule = useCallback(
    (mod: RevolveFeatureApi, feature?: RevolveFeature, options?: RevolveOpenOptions) => {
      const next = resolveOpenDraft(deps, mod, feature, options);
      if (next === null) return;
      const editId = feature?.id ?? null;
      setEditingFeatureId(editId);
      draftRef.current = next;
      setDraft(next);
      runPreview(mod, next, editId);
    },
    [deps, draftRef, runPreview, setDraft, setEditingFeatureId],
  );
  const openRevolve = useCallback(
    (feature?: RevolveFeature, options?: RevolveOpenOptions) => {
      if (!feature && !deps.hasRevolveProfile) {
        deps.host.toast.show('Draw a closed profile before Revolve', 'warn');
        return;
      }
      const loaded = deps.featureBridge.getLoaded();
      if (loaded) {
        openWithModule(loaded, feature, options);
        return;
      }
      void deps.featureBridge.load().then(
        (mod) => {
          openWithModule(mod, feature, options);
        },
        () => {
          deps.host.toast.show('Could not load Revolve tool', 'warn');
        },
      );
    },
    [deps, openWithModule],
  );
  return { runPreview, openRevolve };
}

/** Feature-owned Revolve session consuming `FeatureHostContext`. */
export function useRevolveFeatureSession(deps: RevolveFeatureSessionDeps) {
  const [draft, setDraft] = useState<RevolveDraft | null>(null);
  const draftRef = useRef<RevolveDraft | null>(null);
  const [editingFeatureId, setEditingFeatureId] = useState<NodeId | null>(null);
  const { runPreview, openRevolve } = useRevolveOpeners(
    deps,
    draftRef,
    setDraft,
    setEditingFeatureId,
  );

  const updateDraft = useCallback(
    (patch: Partial<RevolveDraft>) => {
      const current = draftRef.current;
      if (current === null) return;
      const next: RevolveDraft = { ...current, ...patch };
      draftRef.current = next;
      setDraft(next);
      const mod = deps.featureBridge.getLoaded();
      if (mod) runPreview(mod, next, editingFeatureId);
    },
    [deps.featureBridge, editingFeatureId, runPreview],
  );

  const applyDraft = useCallback(() => {
    const current = draftRef.current;
    const mod = deps.featureBridge.getLoaded();
    if (current === null || !mod) return;
    commitRevolveDraft(deps, mod, current, editingFeatureId, () => {
      deps.host.picking.clearPickedGhosts();
      deps.host.kernel.clearPreview();
      draftRef.current = null;
      setDraft(null);
      setEditingFeatureId(null);
    });
  }, [deps, editingFeatureId]);

  const cancelDraft = useCallback(() => {
    if (draftRef.current === null) return;
    deps.host.kernel.clearPreview();
    draftRef.current = null;
    setDraft(null);
    setEditingFeatureId(null);
  }, [deps.host.kernel]);

  const mod = deps.featureBridge.getLoaded();
  const isDraftValid =
    mod !== null &&
    draft !== null &&
    mod.validateRevolveDraft(deps.doc, draft, deps.hasBodyExcept(editingFeatureId)).ok;
  const canApply = deps.kernelStatus === 'ready' && isDraftValid;
  const toolPreviewTone = revolveToolPreviewTone(draft, isDraftValid);

  const renderPanel = (pad: RevolvePadBindings): ReactElement | null => {
    if (draft === null || !mod) return null;
    return buildPanelElement({ deps, mod, draft, editingFeatureId, pad, canApply, updateDraft });
  };

  return {
    open: draft !== null,
    draft,
    editingFeatureId,
    toolPreviewTone,
    canApply,
    openRevolve,
    updateDraft,
    applyDraft,
    cancelDraft,
    renderPanel,
  };
}
