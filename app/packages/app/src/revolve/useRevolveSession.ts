import { createElement, useCallback, useRef, useState, type ReactElement } from 'react';
import {
  isFeatureEnabled,
  setActiveSketchCommand,
  updateFeatureCommand,
  type Feature,
  type NodeId,
  type ProjectDocument,
  type RevolveAngleMode,
  type RevolveFeature,
  type RevolveOperation,
} from '@3da/core';
import type { ModelSelectionRef } from '@3da/render';
import type { NumberPadKey } from '@3da/ui';
import { defaultIsoCamera } from '../../../features/view-cube/src/index';
import type { RevolveDraft } from '../../../features/revolve/src/index';
import { resolveSelectedPartSketchId } from '../model/partSketchInput';
import type { BodyMeshView, RebuildController } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import {
  getLoadedRevolveFeature,
  loadRevolveFeature,
  type RevolveFeatureModule,
} from './revolveLoader';
import { LazyRevolvePanel } from './LazyRevolvePanel';
import { isRevolvePadInvalid } from './revolveNumberPad';
import { ghostAxisLabel } from './revolveGhostBinding';
import {
  revolveDraftMatchesFeature,
  revolveToolPreviewFeature,
  revolveToolPreviewTone,
} from './revolveSessionHelpers';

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

export type RevolveSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly rebuild: RebuildController;
  readonly features: readonly Feature[];
  readonly componentId: NodeId;
  readonly hasRevolveProfile: boolean;
  readonly hasBodyExcept: (featureId: NodeId | null) => boolean;
  readonly meshes: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly kernelError: string | null;
  readonly onRetryKernel: () => void;
  readonly setSelectedFeatureId: (id: NodeId | null) => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setAppMode: (mode: 'model') => void;
  readonly startKernel: () => void;
  readonly onBeforeOpen: () => void;
};

function selectedBodyIds(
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

function buildPreviewList(
  features: readonly Feature[],
  editingFeatureId: NodeId | null,
  preview: RevolveFeature,
): Feature[] {
  if (!editingFeatureId) return [...features, preview];
  return features.map((f) =>
    f.id === editingFeatureId ? { ...preview, id: f.id, name: f.name } : f,
  );
}

function commitRevolveDraft(
  deps: RevolveSessionDeps,
  mod: RevolveFeatureModule,
  draft: RevolveDraft,
  editingFeatureId: NodeId | null,
  clear: () => void,
): void {
  const valid = mod.validateRevolveDraft(deps.doc, draft, deps.hasBodyExcept(editingFeatureId));
  if (!valid.ok) {
    deps.showToast(valid.reason, 'warn');
    return;
  }
  try {
    if (editingFeatureId) {
      if (draft.sketchId === null || draft.axis === null) return;
      const stored = deps.features.find((f) => f.id === editingFeatureId);
      if (revolveDraftMatchesFeature(draft, stored)) {
        deps.setSelectedFeatureId(editingFeatureId);
        clear();
        deps.showToast('Revolve applied');
        return;
      }
      deps.runtime.store.dispatch(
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
      const applied = mod.applyRevolveDraft(deps.runtime.store, draft, deps.runtime.nextId);
      if (applied === null) {
        deps.showToast('Revolve could not be applied', 'warn');
        return;
      }
      deps.setSelectedFeatureId(applied.featureId);
    }
  } catch (error) {
    deps.showToast(error instanceof Error ? error.message : 'Revolve could not be applied', 'warn');
    return;
  }
  clear();
  deps.showToast('Revolve applied');
}

function computePanelState(
  deps: RevolveSessionDeps,
  mod: RevolveFeatureModule,
  draft: RevolveDraft,
  editingFeatureId: NodeId | null,
) {
  const hasExistingBody = deps.hasBodyExcept(editingFeatureId);
  const candidates = mod.listRevolveSketchCandidates(deps.doc);
  const currentCand = candidates.find((c) => c.sketchId === draft.sketchId) ?? null;
  const ownAxisLines =
    draft.sketchId !== null ? mod.listSketchAxisLines(deps.doc, draft.sketchId) : [];
  // A ghost line of another sketch used as the axis shows as `Sketch 2 · Line 1` (frame mt-15).
  const axis = draft.axis;
  const foreign =
    axis?.kind === 'line' && axis.sketchId !== undefined && axis.sketchId !== draft.sketchId
      ? mod.listSketchAxisLines(deps.doc, axis.sketchId).find((l) => l.entityId === axis.entityId)
      : undefined;
  const foreignName = axis?.kind === 'line' ? deps.doc.nodes[axis.sketchId ?? '']?.name : undefined;
  const axisLines =
    foreign && foreignName
      ? [{ ...foreign, label: ghostAxisLabel(foreignName, foreign.label) }, ...ownAxisLines]
      : ownAxisLines;
  const baseAxes =
    draft.sketchId !== null ? mod.availableBaseAxesForSketch(deps.doc, draft.sketchId) : [];
  const validation = mod.validateRevolveDraft(deps.doc, draft, hasExistingBody);
  const compName = deps.doc.nodes[deps.doc.activeComponentId]?.name ?? 'Part 1';
  const featureLabel = editingFeatureId
    ? (deps.features.find((f) => f.id === editingFeatureId)?.name ?? 'Revolve')
    : mod.nextRevolveName(deps.doc);
  return {
    hasExistingBody,
    candidates,
    currentCand,
    axisLines,
    ownAxisLines,
    baseAxes,
    validation,
    contextLabel: currentCand ? `${compName} · ${currentCand.sketchName}` : compName,
    featureLabel,
  };
}

function buildPanelCallbacks(args: {
  readonly deps: RevolveSessionDeps;
  readonly mod: RevolveFeatureModule;
  readonly draft: RevolveDraft;
  readonly st: ReturnType<typeof computePanelState>;
  readonly updateDraft: (patch: Partial<RevolveDraft>) => void;
}) {
  const { deps, mod, draft, st, updateDraft } = args;
  return {
    onClearProfile: () => {
      updateDraft({ sketchId: null, profileIds: undefined, ghostPick: undefined });
    },
    onCycleProfile: () => {
      if (st.candidates.length === 0) return;
      const idx = st.candidates.findIndex((c) => c.sketchId === draft.sketchId);
      const next = st.candidates[(idx + 1) % st.candidates.length];
      if (!next) return;
      updateDraft({
        sketchId: next.sketchId,
        profileIds: undefined,
        ghostPick: undefined,
        axis: mod.pickDefaultAxis(deps.doc, next.sketchId),
      });
    },
    onSelectAxis: (axis: RevolveDraft['axis']) => {
      updateDraft({ axis });
    },
    onCycleAxisLine: () => {
      if (st.ownAxisLines.length === 0) return;
      const curId =
        draft.axis?.kind === 'line' && draft.axis.sketchId === undefined
          ? draft.axis.entityId
          : null;
      const idx = st.ownAxisLines.findIndex((l) => l.entityId === curId);
      const next = st.ownAxisLines[(idx + 1) % st.ownAxisLines.length];
      if (next) updateDraft({ axis: { kind: 'line', entityId: next.entityId } });
    },
    onAngleMode: (mode: RevolveAngleMode) => {
      updateDraft({
        angleMode: mode,
        angleDeg: mode === 'full' ? 360 : draft.angleMode === 'full' ? 180 : draft.angleDeg,
      });
    },
    onFlip: () => {
      updateDraft({ flip: !draft.flip });
    },
    onOperation: (operation: RevolveOperation) => {
      updateDraft({ operation });
    },
  };
}

function revolveSelectionProps(args: {
  readonly deps: RevolveSessionDeps;
  readonly mod: RevolveFeatureModule;
  readonly draft: RevolveDraft;
  readonly editingFeatureId: NodeId | null;
  readonly candidates: ReturnType<typeof computePanelState>['candidates'];
  readonly updateDraft: (patch: Partial<RevolveDraft>) => void;
}) {
  const { deps, mod, draft, editingFeatureId, candidates, updateDraft } = args;
  const sketchOptions =
    editingFeatureId === null
      ? candidates.map((c) => ({ id: c.sketchId, label: c.sketchName }))
      : undefined;
  const onSelectSketch =
    sketchOptions && sketchOptions.length > 1
      ? (sketchId: string) => {
          updateDraft({
            sketchId,
            profileIds: undefined,
            ghostPick: undefined,
            axis: mod.pickDefaultAxis(deps.doc, sketchId),
          });
        }
      : undefined;
  const pickedChips =
    draft.profileIds && draft.profileIds.length > 0
      ? draft.profileIds.map((id, i) => ({ id, label: `Profile ${String(i + 1)}` }))
      : undefined;
  const onRemovePickedChip =
    pickedChips && pickedChips.length > 0
      ? (id: string) => {
          updateDraft({ profileIds: (draft.profileIds ?? []).filter((p) => p !== id) });
        }
      : undefined;
  return { sketchOptions, onSelectSketch, pickedChips, onRemovePickedChip };
}

function buildPanelElement(args: {
  readonly deps: RevolveSessionDeps;
  readonly mod: RevolveFeatureModule;
  readonly draft: RevolveDraft;
  readonly editingFeatureId: NodeId | null;
  readonly pad: RevolvePadBindings;
  readonly canApply: boolean;
  readonly updateDraft: (patch: Partial<RevolveDraft>) => void;
}): ReactElement {
  const { deps, mod, draft, editingFeatureId, pad, canApply, updateDraft } = args;
  const st = computePanelState(deps, mod, draft, editingFeatureId);
  const cbs = buildPanelCallbacks({ deps, mod, draft, st, updateDraft });
  const selProps = revolveSelectionProps({
    deps,
    mod,
    draft,
    editingFeatureId,
    candidates: st.candidates,
    updateDraft,
  });
  const axisNodes = Object.values(deps.doc.nodes)
    .filter((n) => n.kind === 'axis' && n.parentId === deps.doc.activeComponentId)
    .map((n) => ({ id: n.id, name: n.name }));
  return createElement(LazyRevolvePanel, {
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

/** Opens on a ghost sketch picked in Select (frame mt-12): every closed profile of it is on. */
export type RevolveOpenOptions = { readonly sketchId: NodeId; readonly ghostPick: true };

function resolveOpenDraft(
  deps: RevolveSessionDeps,
  mod: RevolveFeatureModule,
  feature?: RevolveFeature,
  options?: RevolveOpenOptions,
): RevolveDraft | null {
  const selectedSketchId = resolveSelectedPartSketchId({
    doc: deps.doc,
    selectedSolids: deps.selectedSolids,
    pickedSketchIds: deps.runtime.pickState.getSnapshot().pickedSketchIds,
  });
  const targetSketch =
    feature?.sketchId ??
    options?.sketchId ??
    selectedSketchId ??
    mod.findSketchForRevolve(deps.doc, deps.doc.activeSketchId);
  if (targetSketch === null) {
    deps.showToast('Draw a closed profile before Revolve', 'warn');
    return null;
  }
  deps.onBeforeOpen();
  deps.startKernel();
  deps.runtime.toolManager.deactivate({ force: 'discard' });
  if (deps.runtime.store.getDocument().activeSketchId !== null) {
    deps.runtime.store.applyTransient(setActiveSketchCommand(null));
  }
  deps.runtime.store.setCamera(defaultIsoCamera(deps.runtime.store.getCamera()));
  deps.setAppMode('model');
  const targetIds = selectedBodyIds(deps.selectedSolids, deps.meshes);
  if (feature) return mod.draftFromRevolveFeature(feature, targetIds);
  const base = mod.defaultRevolveDraft(deps.doc, targetSketch, targetIds);
  if (!options) return base;
  const regions = mod
    .listRevolveSketchCandidates(deps.doc)
    .find((c) => c.sketchId === targetSketch);
  return { ...base, profileIds: (regions?.regions ?? []).map((r) => r.outer.id), ghostPick: true };
}

function useRevolveOpeners(
  deps: RevolveSessionDeps,
  draftRef: { current: RevolveDraft | null },
  setDraft: (next: RevolveDraft | null) => void,
  setEditingFeatureId: (id: NodeId | null) => void,
) {
  const runPreview = useCallback(
    (mod: RevolveFeatureModule, next: RevolveDraft, editId: NodeId | null) => {
      const valid = mod.validateRevolveDraft(deps.doc, next, deps.hasBodyExcept(editId));
      const previewFeature = valid.ok ? mod.buildRevolvePreviewFeature(next) : null;
      const toolFeature = valid.ok ? revolveToolPreviewFeature(next) : null;
      if (!previewFeature || !toolFeature) {
        deps.rebuild.clearPreview();
        return;
      }
      void deps.rebuild
        .preview(buildPreviewList(deps.features, editId, previewFeature), 'preview')
        .catch(() => undefined);
      void deps.rebuild.toolPreview([toolFeature], 'preview').catch(() => undefined);
    },
    [deps],
  );
  const openWithModule = useCallback(
    (mod: RevolveFeatureModule, feature?: RevolveFeature, options?: RevolveOpenOptions) => {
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
        deps.showToast('Draw a closed profile before Revolve', 'warn');
        return;
      }
      const loaded = getLoadedRevolveFeature();
      if (loaded) {
        openWithModule(loaded, feature, options);
        return;
      }
      void loadRevolveFeature().then(
        (mod) => {
          openWithModule(mod, feature, options);
        },
        () => {
          deps.showToast('Could not load Revolve tool', 'warn');
        },
      );
    },
    [deps, openWithModule],
  );
  return { runPreview, openRevolve };
}

export function useRevolveSession(deps: RevolveSessionDeps) {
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
      const mod = getLoadedRevolveFeature();
      if (mod) runPreview(mod, next, editingFeatureId);
    },
    [editingFeatureId, runPreview],
  );

  const applyDraft = useCallback(() => {
    const current = draftRef.current;
    const mod = getLoadedRevolveFeature();
    if (current === null || !mod) return;
    commitRevolveDraft(deps, mod, current, editingFeatureId, () => {
      if (isFeatureEnabled('partSketchInputs')) deps.runtime.pickState.clearPicked();
      deps.rebuild.clearPreview();
      draftRef.current = null;
      setDraft(null);
      setEditingFeatureId(null);
    });
  }, [deps, editingFeatureId]);

  const cancelDraft = useCallback(() => {
    if (draftRef.current === null) return;
    deps.rebuild.clearPreview();
    draftRef.current = null;
    setDraft(null);
    setEditingFeatureId(null);
  }, [deps.rebuild]);

  const mod = getLoadedRevolveFeature();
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

export type RevolveSession = ReturnType<typeof useRevolveSession>;
export { isRevolvePadInvalid };
