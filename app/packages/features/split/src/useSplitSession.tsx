import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  setActiveSketchCommand,
  type CameraState,
  type Feature,
  type FeatureHostContext,
  type HostBodyMeshView,
  type HostBoundingBoxMm,
  type HostRebuildSummary,
  type ModelSelectionRef,
  type NodeId,
  type ProjectDocument,
  type SplitFeature,
  type ToolPreviewTone,
  type WorldPlanePreview,
} from '@3da/core';
import type { SplitBodyOption, SplitDraft, SplitVolumesSummary } from './index';
import type { SplitToolKind } from './manifest';

export type SplitFeatureModuleHandle = {
  readonly load: () => Promise<unknown>;
  readonly getLoaded: () => unknown;
};

export type SplitSplittableBody = {
  readonly id: NodeId;
  readonly name: string;
  readonly boundingBoxMm: HostBoundingBoxMm;
};

export type SplitTransformResult = {
  readonly visual: unknown;
  readonly previewPlanes: readonly WorldPlanePreview[];
  readonly hasOffsetControl: boolean;
  readonly offsetMm: number | null;
  readonly updateOffsetMm: (mm: number) => void;
  readonly onSelectToolKind: (kind: SplitToolKind) => void;
  readonly onCenter: () => void;
  readonly onFlip: () => void;
  readonly onReset: () => void;
};

export type SplitSessionAdapters<TBridge = unknown> = {
  readonly emptyVolumes: SplitVolumesSummary;
  readonly listBodies: () => readonly SplitSplittableBody[];
  readonly listSketches: () => readonly SplitBodyOption[];
  readonly buildPanelBodies: (
    bodies: readonly SplitSplittableBody[],
    editingFeatureId: NodeId | null,
    draft: SplitDraft | null,
  ) => readonly SplitBodyOption[];
  readonly resolveDefaultBodyId: (bodies: readonly SplitSplittableBody[]) => NodeId | null;
  readonly resolveDefaultDraft: (
    defaultBodyId: NodeId,
    bodies: readonly SplitSplittableBody[],
  ) => SplitDraft;
  readonly draftFromFeature: (feature: SplitFeature) => SplitDraft;
  readonly canCommit: (
    draft: SplitDraft | null,
    bodies: readonly SplitSplittableBody[],
    editing: boolean,
    previewOk: boolean,
    previewError: string | null,
  ) => boolean;
  readonly pickHit: (
    current: SplitDraft,
    hit: ModelSelectionRef | null,
  ) => Partial<SplitDraft> | null;
  readonly formatHint: (
    draft: SplitDraft,
    doc: ProjectDocument,
    editingName: string | undefined,
  ) => string;
  readonly previewTone: (previewError: string | null) => ToolPreviewTone | null;
  readonly preloadFeature: () => void;
  readonly dispatchPreview: (args: {
    readonly next: SplitDraft;
    readonly editId: NodeId | null;
    readonly seq: number;
    readonly seqRef: { current: number };
    readonly bodies: readonly SplitSplittableBody[];
    readonly previewErrorRef: { current: string | null };
    readonly previewOkRef: { current: boolean };
    readonly previewPendingRef: { current: Promise<void> | null };
    readonly setPreviewVolumes: (v: SplitVolumesSummary) => void;
    readonly setPreviewError: (msg: string | null) => void;
  }) => void;
  readonly commitSplit: (
    current: SplitDraft,
    editId: NodeId | null,
    clear: () => void,
    applyingRef: { current: boolean },
    draftRef: { current: SplitDraft | null },
    editingIdRef: { current: NodeId | null },
  ) => void;
  readonly createNumberPadBridge: (args: {
    readonly isOpen: () => boolean;
    readonly getDraft: () => SplitDraft | null;
    readonly updateDraft: (patch: Partial<SplitDraft>) => void;
  }) => TBridge;
  readonly useTransformControls: (args: {
    readonly bodies: readonly SplitSplittableBody[];
    readonly sketches: readonly SplitBodyOption[];
    readonly draft: SplitDraft | null;
    readonly draftRef: { current: SplitDraft | null };
    readonly previewOk: boolean;
    readonly updateDraft: (patch: Partial<SplitDraft>) => void;
  }) => SplitTransformResult;
  readonly renderPanel: (args: {
    readonly draft: SplitDraft;
    readonly panelBodies: readonly SplitBodyOption[];
    readonly sketches: readonly SplitBodyOption[];
    readonly editingFeatureId: NodeId | null;
    readonly editingName: string | undefined;
    readonly previewError: string | null;
    readonly previewVolumes: SplitVolumesSummary;
    readonly canApply: boolean;
    readonly tf: SplitTransformResult;
    readonly pad: unknown;
    readonly showKeypadButton: boolean | undefined;
    readonly updateDraft: (patch: Partial<SplitDraft>) => void;
    readonly applySplit: () => void;
    readonly cancelSplit: () => boolean;
  }) => ReactElement | null;
  readonly renderGizmoOverlay: (args: {
    readonly draft: SplitDraft;
    readonly visual: unknown;
    readonly updateDraft: (patch: Partial<SplitDraft>) => void;
    readonly isTouch?: boolean | undefined;
  }) => ReactElement | null;
  readonly syncExternalPreview: (
    open: boolean,
    editingFeatureId: NodeId | null,
    tone: ToolPreviewTone | null,
  ) => void;
  readonly disabledReason: string;
};

export type SplitFeatureSessionDeps<TBridge = unknown> = {
  readonly host: FeatureHostContext;
  readonly doc: ProjectDocument;
  readonly features: readonly Feature[];
  readonly meshes: readonly HostBodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly lastRebuild?: HostRebuildSummary | null | undefined;
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly camera?: CameraState | undefined;
  readonly viewport?: { readonly width: number; readonly height: number } | undefined;
  readonly onBeforeOpen: () => void;
  readonly adapters: SplitSessionAdapters<TBridge>;
};

function useSplitPreviewState(
  deps: SplitFeatureSessionDeps,
  bodies: readonly SplitSplittableBody[],
) {
  const [draft, setDraft] = useState<SplitDraft | null>(null);
  const draftRef = useRef<SplitDraft | null>(null);
  const previewSeqRef = useRef(0);
  const previewErrorRef = useRef<string | null>(null);
  const previewOkRef = useRef(false);
  const previewPendingRef = useRef<Promise<void> | null>(null);
  const editingIdRef = useRef<NodeId | null>(null);
  const [editingFeatureId, setEditingFeatureId] = useState<NodeId | null>(null);
  const [previewOk, setPreviewOk] = useState(false);
  const [previewVolumes, setPreviewVolumes] = useState<SplitVolumesSummary>(
    deps.adapters.emptyVolumes,
  );
  const [previewError, setPreviewError] = useState<string | null>(null);

  const runPreview = useCallback(
    (next: SplitDraft) => {
      deps.adapters.dispatchPreview({
        next,
        editId: editingIdRef.current,
        seq: (previewSeqRef.current += 1),
        seqRef: previewSeqRef,
        bodies,
        previewErrorRef,
        previewOkRef,
        previewPendingRef,
        setPreviewVolumes: (v) => {
          setPreviewVolumes(v);
          setPreviewOk(previewOkRef.current);
        },
        setPreviewError,
      });
    },
    [bodies, deps.adapters],
  );

  const clear = useCallback(() => {
    previewSeqRef.current += 1;
    deps.host.kernel.clearPreview();
    draftRef.current = null;
    previewErrorRef.current = null;
    previewOkRef.current = false;
    previewPendingRef.current = null;
    editingIdRef.current = null;
    setEditingFeatureId(null);
    setDraft(null);
    setPreviewOk(false);
    setPreviewVolumes(deps.adapters.emptyVolumes);
    setPreviewError(null);
  }, [deps.adapters.emptyVolumes, deps.host.kernel]);

  return {
    draft,
    setDraft,
    draftRef,
    previewOk,
    previewVolumes,
    previewError,
    previewErrorRef,
    previewOkRef,
    previewPendingRef,
    editingIdRef,
    editingFeatureId,
    setEditingFeatureId,
    runPreview,
    clear,
  };
}

function useSplitOpeners(
  deps: SplitFeatureSessionDeps,
  bodies: readonly SplitSplittableBody[],
  state: ReturnType<typeof useSplitPreviewState>,
) {
  const { setDraft, draftRef, editingIdRef, setEditingFeatureId, runPreview } = state;

  const prepareOpen = useCallback(() => {
    deps.host.kernel.startKernel();
    deps.adapters.preloadFeature();
    deps.onBeforeOpen();
    if (deps.host.document.getDocument().activeSketchId !== null) {
      deps.host.document.store.applyTransient(setActiveSketchCommand(null));
    }
    deps.host.viewport.setAppMode('model');
  }, [deps]);

  const begin = useCallback(
    (next: SplitDraft, editId: NodeId | null) => {
      editingIdRef.current = editId;
      setEditingFeatureId(editId);
      draftRef.current = next;
      setDraft(next);
      runPreview(next);
    },
    [draftRef, editingIdRef, runPreview, setDraft, setEditingFeatureId],
  );

  return useCallback(
    (feature?: SplitFeature) => {
      if (feature) {
        prepareOpen();
        begin(deps.adapters.draftFromFeature(feature), feature.id);
        return;
      }
      const bodyId = deps.adapters.resolveDefaultBodyId(bodies);
      if (bodyId === null) {
        deps.host.toast.show(deps.adapters.disabledReason, 'warn');
        return;
      }
      prepareOpen();
      begin(deps.adapters.resolveDefaultDraft(bodyId, bodies), null);
    },
    [begin, bodies, deps.adapters, deps.host.toast, prepareOpen],
  );
}

function useSplitActions(
  deps: SplitFeatureSessionDeps,
  bodies: readonly SplitSplittableBody[],
  state: ReturnType<typeof useSplitPreviewState>,
) {
  const applyingRef = useRef(false);
  const {
    setDraft,
    draftRef,
    previewErrorRef,
    previewOkRef,
    previewPendingRef,
    editingIdRef,
    runPreview,
    clear,
  } = state;
  const openSplit = useSplitOpeners(deps, bodies, state);

  const updateDraft = useCallback(
    (patch: Partial<SplitDraft>) => {
      if (draftRef.current === null) return;
      const next: SplitDraft = { ...draftRef.current, ...patch };
      draftRef.current = next;
      setDraft(next);
      runPreview(next);
    },
    [draftRef, runPreview, setDraft],
  );

  const runApply = useCallback(() => {
    const current = draftRef.current;
    const editId = editingIdRef.current;
    if (
      !current ||
      !deps.adapters.canCommit(
        current,
        bodies,
        editId !== null,
        previewOkRef.current,
        previewErrorRef.current,
      )
    ) {
      return;
    }
    deps.adapters.commitSplit(current, editId, clear, applyingRef, draftRef, editingIdRef);
  }, [bodies, clear, deps.adapters, draftRef, editingIdRef, previewErrorRef, previewOkRef]);

  const applySplit = useCallback(() => {
    const pending = previewPendingRef.current;
    if (pending === null) {
      runApply();
      return;
    }
    void pending.then(applySplit);
  }, [previewPendingRef, runApply]);

  const cancelSplit = useCallback((): boolean => {
    if (draftRef.current === null) return false;
    clear();
    return true;
  }, [clear, draftRef]);

  return { openSplit, updateDraft, applySplit, cancelSplit };
}

function useSplitSyncEffects(
  deps: SplitFeatureSessionDeps,
  draftOpen: boolean,
  editingFeatureId: NodeId | null,
  previewError: string | null,
): void {
  const tone = deps.adapters.previewTone(previewError);
  const ownedRef = useRef(false);
  const syncRef = useRef(deps.adapters.syncExternalPreview);
  syncRef.current = deps.adapters.syncExternalPreview;
  useEffect(() => {
    if (draftOpen) {
      ownedRef.current = true;
      syncRef.current(true, editingFeatureId, tone);
    } else if (ownedRef.current) {
      ownedRef.current = false;
      syncRef.current(false, null, null);
    }
  }, [draftOpen, editingFeatureId, tone]);
  useEffect(
    () => () => {
      if (ownedRef.current) {
        ownedRef.current = false;
        syncRef.current(false, null, null);
      }
    },
    [],
  );
}

function buildSplitRenderers(args: {
  readonly deps: SplitFeatureSessionDeps;
  readonly state: ReturnType<typeof useSplitPreviewState>;
  readonly actions: ReturnType<typeof useSplitActions>;
  readonly tf: SplitTransformResult;
  readonly panelBodies: readonly SplitBodyOption[];
  readonly sketches: readonly SplitBodyOption[];
  readonly editingFeatureId: NodeId | null;
  readonly editingName: string | undefined;
  readonly canApply: boolean;
}) {
  const {
    deps,
    state,
    actions,
    tf,
    panelBodies,
    sketches,
    editingFeatureId,
    editingName,
    canApply,
  } = args;
  return {
    renderPanel: (pad: unknown, showKeypadButton: boolean | undefined) =>
      state.draft === null
        ? null
        : deps.adapters.renderPanel({
            draft: state.draft,
            panelBodies,
            sketches,
            editingFeatureId,
            editingName,
            previewError: state.previewError,
            previewVolumes: state.previewVolumes,
            canApply,
            tf,
            pad,
            showKeypadButton,
            updateDraft: actions.updateDraft,
            applySplit: actions.applySplit,
            cancelSplit: actions.cancelSplit,
          }),
    renderGizmoOverlay: (isTouch?: boolean) =>
      state.draft && tf.visual && deps.camera && deps.viewport
        ? deps.adapters.renderGizmoOverlay({
            draft: state.draft,
            visual: tf.visual,
            updateDraft: actions.updateDraft,
            isTouch,
          })
        : null,
  };
}

/** Feature-owned Split body session consuming `FeatureHostContext`. */
export function useSplitFeatureSession<TBridge = unknown>(deps: SplitFeatureSessionDeps<TBridge>) {
  const bodies = useMemo(() => deps.adapters.listBodies(), [deps.adapters]);
  const sketches = useMemo(() => deps.adapters.listSketches(), [deps.adapters]);
  const state = useSplitPreviewState(deps, bodies);
  const actions = useSplitActions(deps, bodies, state);

  const onPickHit = useCallback(
    (hit: ModelSelectionRef | null) => {
      const current = state.draftRef.current;
      if (!current) return;
      const patch = deps.adapters.pickHit(current, hit);
      if (patch) actions.updateDraft(patch);
    },
    [actions, deps.adapters, state.draftRef],
  );

  const bridge = useMemo<TBridge>(
    () =>
      deps.adapters.createNumberPadBridge({
        isOpen: () => state.draftRef.current !== null,
        getDraft: () => state.draftRef.current,
        updateDraft: actions.updateDraft,
      }),
    [actions.updateDraft, deps.adapters, state.draftRef],
  );

  const editingFeatureId = state.editingFeatureId;
  const canApply = deps.adapters.canCommit(
    state.draft,
    bodies,
    editingFeatureId !== null,
    state.previewOk,
    state.previewError,
  );
  const draftOpen = state.draft !== null;
  useSplitSyncEffects(deps, draftOpen, editingFeatureId, state.previewError);

  const panelBodies = useMemo(
    () => deps.adapters.buildPanelBodies(bodies, editingFeatureId, state.draft),
    [bodies, deps.adapters, editingFeatureId, state.draft],
  );
  const tf = deps.adapters.useTransformControls({
    bodies,
    sketches,
    draft: state.draft,
    draftRef: state.draftRef,
    previewOk: state.previewOk,
    updateDraft: actions.updateDraft,
  });
  const editingName =
    editingFeatureId !== null
      ? deps.features.find((f) => f.id === editingFeatureId)?.name
      : undefined;
  const renderers = buildSplitRenderers({
    deps,
    state,
    actions,
    tf,
    panelBodies,
    sketches,
    editingFeatureId,
    editingName,
    canApply,
  });

  return {
    open: draftOpen,
    editingFeatureId,
    toolKind: state.draft?.toolKind ?? null,
    canSplit: bodies.length > 0,
    hint: state.draft ? deps.adapters.formatHint(state.draft, deps.doc, editingName) : null,
    bridge,
    previewPlanes: tf.previewPlanes,
    hasOffsetControl: tf.hasOffsetControl,
    offsetMm: tf.offsetMm,
    updateOffsetMm: tf.updateOffsetMm,
    openSplit: actions.openSplit,
    onPickHit,
    applySplit: actions.applySplit,
    cancelSplit: actions.cancelSplit,
    ...renderers,
  };
}
