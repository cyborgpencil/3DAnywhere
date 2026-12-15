import { createElement, useCallback, useMemo, type ReactElement } from 'react';
import type {
  CameraState,
  Feature,
  ModelSelectionRef,
  NodeId,
  ProjectDocument,
  SplitFeature,
  WorldPlanePreview,
} from '@3da/core';
import { SPLIT_DISABLED_REASON, type SplitToolKind } from '../../../features/split/src/manifest';
import {
  useSplitFeatureSession,
  type SplitSessionAdapters,
} from '../../../features/split/src/useSplitSession';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { BodyMeshView, RebuildController } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge, useNumberPadControls } from '../useSketchNumberPad';
import { loadWorldView } from '../world/worldViewLoader';
import { commitSplitWithModule, dispatchSplitPreview } from './splitCommitHelpers';
import { getLoadedSplitFeature, loadSplitFeature } from './splitFeatureLoader';
import { SplitGizmoOverlay } from './SplitGizmoOverlay';
import { createSplitNumberPadBridge } from './splitNumberPad';
import {
  buildSplitPanelBodies,
  canCommitSplit,
  EMPTY_SPLIT_VOLUMES,
  formatSplitHint,
  listSplittableBodies,
  listSplittableSketches,
  resolveDefaultBodyId,
  resolveDefaultSplitDraft,
  resolveSplitBodyPick,
  resolveSplitFacePick,
  splitDraftFromFeature,
  splitToolPreviewTone,
  type SplitPlaneVisual,
} from './splitSessionHelpers';
import { buildSplitPanelElement } from './SplitSessionPanel';
import { useSplitTransformControls } from './useSplitTransformControls';

export type SplitSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly rebuild: RebuildController;
  readonly features: readonly Feature[];
  readonly meshes: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly outlinerNodeId: NodeId | null;
  readonly timelineFeatureId: NodeId | null;
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly camera?: CameraState | undefined;
  readonly viewport?: { readonly width: number; readonly height: number } | undefined;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setAppMode: (mode: 'model') => void;
  readonly startKernel: () => void;
  readonly onBeforeOpen: () => void;
  readonly onSelectFeature: (id: NodeId) => void;
};

export type SplitSession = {
  readonly open: boolean;
  readonly editingFeatureId: NodeId | null;
  readonly toolKind: SplitToolKind | null;
  readonly canSplit: boolean;
  readonly hint: string | null;
  readonly bridge: CustomNumberPadBridge;
  readonly previewPlanes: readonly WorldPlanePreview[];
  readonly hasOffsetControl: boolean;
  readonly offsetMm: number | null;
  readonly updateOffsetMm: (mm: number) => void;
  readonly openSplit: (feature?: SplitFeature) => void;
  readonly onPickHit: (hit: ModelSelectionRef | null) => void;
  readonly applySplit: () => void;
  readonly cancelSplit: () => boolean;
  readonly renderPanel: (
    pad: ReturnType<typeof useNumberPadControls>,
    showKeypadButton: boolean | undefined,
  ) => ReactElement | null;
  readonly renderGizmoOverlay: (isTouch?: boolean) => ReactElement | null;
};

function useSplitCommitAdapter(deps: SplitSessionDeps): SplitSessionAdapters['commitSplit'] {
  return useCallback(
    (current, editId, clear, applyingRef, draftRef, editingIdRef) => {
      const loaded = getLoadedSplitFeature();
      if (loaded) {
        commitSplitWithModule(loaded, deps, current, editId, clear);
        return;
      }
      if (applyingRef.current) return;
      applyingRef.current = true;
      void loadSplitFeature().then(
        (mod) => {
          applyingRef.current = false;
          if (draftRef.current !== null) {
            commitSplitWithModule(mod, deps, draftRef.current, editingIdRef.current, clear);
          }
        },
        () => {
          applyingRef.current = false;
          deps.showToast('Split tool could not be loaded', 'warn');
        },
      );
    },
    [deps],
  );
}

function buildSplitAdapters(
  deps: SplitSessionDeps,
  commitSplit: SplitSessionAdapters<CustomNumberPadBridge>['commitSplit'],
): SplitSessionAdapters<CustomNumberPadBridge> {
  return {
    emptyVolumes: EMPTY_SPLIT_VOLUMES,
    disabledReason: SPLIT_DISABLED_REASON,
    listBodies: () => listSplittableBodies(deps.doc, deps.meshes),
    listSketches: () => listSplittableSketches(deps.doc),
    buildPanelBodies: (bodies, editingFeatureId, draft) =>
      buildSplitPanelBodies(bodies, deps.doc, editingFeatureId, draft),
    resolveDefaultBodyId: (bodies) =>
      resolveDefaultBodyId(
        bodies,
        deps.selectedSolids,
        deps.meshes,
        deps.outlinerNodeId,
        deps.timelineFeatureId,
        deps.doc,
      ),
    resolveDefaultDraft: (defaultBodyId, bodies) =>
      resolveDefaultSplitDraft({
        doc: deps.doc,
        defaultBodyId,
        bodies,
        selectedSolids: deps.selectedSolids,
        meshes: deps.meshes,
        lastRebuild: deps.rebuild.getLastResult(),
        outlinerNodeId: deps.outlinerNodeId,
        pickedSketchIds: deps.runtime.pickState.getSnapshot().pickedSketchIds,
      }),
    draftFromFeature: (feature) =>
      splitDraftFromFeature(feature, deps.doc, deps.rebuild.getLastResult()),
    canCommit: (draft, bodies, editing, previewOk, previewError) =>
      canCommitSplit(draft, bodies, deps.kernelStatus, previewError, editing, previewOk),
    pickHit: (current, hit) => pickSplitHit(deps, current, hit),
    formatHint: formatSplitHint,
    previewTone: splitToolPreviewTone,
    preloadFeature: () => {
      void loadSplitFeature().catch(() => undefined);
      void loadWorldView().catch(() => undefined);
    },
    dispatchPreview: (args) => {
      dispatchSplitPreview({ ...args, deps });
    },
    commitSplit,
    createNumberPadBridge: (args) =>
      createSplitNumberPadBridge({
        ...args,
        getUnits: () => deps.runtime.store.getDocument().units,
      }),
    useTransformControls: (args) =>
      useSplitTransformControls({
        doc: deps.doc,
        rebuild: deps.rebuild,
        bodies: args.bodies,
        sketches: args.sketches,
        meshes: deps.meshes,
        selectedSolids: deps.selectedSolids,
        draft: args.draft,
        draftRef: args.draftRef,
        previewOk: args.previewOk,
        updateDraft: args.updateDraft,
      }),
    renderPanel: (args) => renderSplitPanel(deps, args),
    renderGizmoOverlay: ({ draft, visual, updateDraft, isTouch }) =>
      renderSplitGizmo(deps, draft, visual, updateDraft, isTouch),
    syncExternalPreview: (draftOpen, editingFeatureId, tone) => {
      deps.runtime.model.externalToolPreview.set(draftOpen ? { editingFeatureId, tone } : null);
    },
  };
}

function renderSplitGizmo(
  deps: SplitSessionDeps,
  draft: Parameters<SplitSessionAdapters['renderGizmoOverlay']>[0]['draft'],
  visual: unknown,
  updateDraft: Parameters<SplitSessionAdapters['renderGizmoOverlay']>[0]['updateDraft'],
  isTouch: boolean | undefined,
): ReactElement | null {
  if (!deps.camera || !deps.viewport) return null;
  return createElement(SplitGizmoOverlay, {
    visual: visual as SplitPlaneVisual,
    draft,
    camera: deps.camera,
    viewport: deps.viewport,
    displayUnit: deps.doc.units.displayUnit,
    isTouch,
    onUpdateDraft: updateDraft,
  });
}

function pickSplitHit(
  deps: SplitSessionDeps,
  current: Parameters<SplitSessionAdapters['pickHit']>[0],
  hit: ModelSelectionRef | null,
): ReturnType<SplitSessionAdapters['pickHit']> {
  if (current.toolKind === 'face') {
    const picked = resolveSplitFacePick(deps.doc, deps.rebuild.getLastResult(), deps.meshes, hit);
    if (picked.status === 'ok') return { face: picked.face, faceLabel: picked.faceLabel };
    if (picked.status === 'curved') deps.showToast('Pick a planar face to split with', 'warn');
    else if (picked.status === 'untagged')
      deps.showToast('That face cannot be referenced yet', 'warn');
    return null;
  }
  if (current.toolKind === 'body') {
    const picked = resolveSplitBodyPick(deps.meshes, hit, current.bodyId);
    if (picked.status === 'ok') return { toolBodyId: picked.toolBodyId };
    if (picked.status === 'same-body') deps.showToast('Pick a different body to cut with', 'warn');
  }
  return null;
}

function renderSplitPanel(
  deps: SplitSessionDeps,
  args: Parameters<SplitSessionAdapters['renderPanel']>[0],
): ReactElement | null {
  return buildSplitPanelElement({
    draft: args.draft,
    panelBodies: args.panelBodies,
    sketches: args.sketches,
    editingFeatureId: args.editingFeatureId,
    editingName: args.editingName,
    previewError: args.previewError,
    previewVolumes: args.previewVolumes,
    kernelStatus: deps.kernelStatus,
    doc: deps.doc,
    canApply: args.canApply,
    canCenter: args.tf.visual !== null,
    pad: args.pad as ReturnType<typeof useNumberPadControls>,
    showKeypadButton: args.showKeypadButton,
    updateDraft: args.updateDraft,
    applySplit: args.applySplit,
    cancelSplit: args.cancelSplit,
    onSelectToolKind: args.tf.onSelectToolKind,
    onCenter: args.tf.onCenter,
    onFlip: args.tf.onFlip,
    onReset: args.tf.onReset,
  });
}

/** App compat host connecting `useSplitFeatureSession` onto `AppRuntime` ports. */
export function useSplitSession(deps: SplitSessionDeps): SplitSession {
  const host = useAppFeatureHost({
    runtime: deps.runtime,
    getSelectedSolids: () => deps.selectedSolids,
    setAppMode: (mode) => {
      if (mode === 'model') deps.setAppMode('model');
    },
    showToast: deps.showToast,
  });

  const commitSplit = useSplitCommitAdapter(deps);
  const adapters = useMemo(() => buildSplitAdapters(deps, commitSplit), [commitSplit, deps]);

  const session = useSplitFeatureSession<CustomNumberPadBridge>({
    host,
    doc: deps.doc,
    features: deps.features,
    meshes: deps.meshes,
    selectedSolids: deps.selectedSolids,
    lastRebuild: deps.rebuild.getLastResult(),
    kernelStatus: deps.kernelStatus,
    camera: deps.camera,
    viewport: deps.viewport,
    onBeforeOpen: deps.onBeforeOpen,
    adapters,
  });

  useRegisterFeatureSession(deps.runtime.featureHostRegistry, {
    id: 'split-session',
    featureId: 'split',
    modeId: 'part',
    lazy: false,
    isActive: () => session.open,
  });

  return session;
}
