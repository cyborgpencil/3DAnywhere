import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  setActiveSketchCommand,
  type Feature,
  type NodeId,
  type ProjectDocument,
  type SplitFeature,
} from '@3da/core';
import type { ModelSelectionRef } from '@3da/render';
import {
  SPLIT_DISABLED_REASON,
  type SplitDraft,
  type SplitToolKind,
} from '../../../features/split/src/manifest';
import { type SplitBodyOption, type SplitVolumesSummary } from '../../../features/split/src/index';
import type { BodyMeshView, RebuildController } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge, useNumberPadControls } from '../useSketchNumberPad';
import { buildSplitPanelElement } from './SplitSessionPanel';
import {
  getLoadedSplitFeature,
  loadSplitFeature,
  type SplitFeatureModule,
} from './splitFeatureLoader';
import { createSplitNumberPadBridge } from './splitNumberPad';
import {
  buildSplitPanelBodies,
  buildSplitPreviewFeatureList,
  canCommitSplit,
  formatSplitHint,
  listSplittableBodies,
  listSplittableSketches,
  resolveDefaultBodyId,
  resolveDefaultSplitDraft,
  resolveSplitBodyPick,
  resolveSplitFacePick,
  splitMissesBody,
  splitToolIncomplete,
  type SplittableBody,
  EMPTY_SPLIT_VOLUMES as EMPTY_VOLUMES,
  readSplitPreviewVolumes,
  SPLIT_MISS_MESSAGE,
  splitDraftFromFeature,
  splitDraftMatchesFeature,
  splitToolPreviewTone,
} from './splitSessionHelpers';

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
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setAppMode: (mode: 'model') => void;
  readonly startKernel: () => void;
  readonly onBeforeOpen: () => void;
  readonly onSelectFeature: (id: NodeId) => void;
};

export type SplitSession = {
  readonly open: boolean;
  /** Id of the Split row being re-edited, or null for a new Split. */
  readonly editingFeatureId: NodeId | null;
  readonly toolKind: SplitToolKind | null;
  readonly canSplit: boolean;
  readonly hint: string | null;
  readonly bridge: CustomNumberPadBridge;
  /** Opens Split: a new one, or the given Split row for re-editing its tool, offset, and keep. */
  readonly openSplit: (feature?: SplitFeature) => void;
  readonly onPickHit: (hit: ModelSelectionRef | null) => void;
  readonly applySplit: () => void;
  readonly cancelSplit: () => boolean;
  readonly renderPanel: (
    pad: ReturnType<typeof useNumberPadControls>,
    showKeypadButton: boolean | undefined,
  ) => ReactElement | null;
};

function commitSplitEdit(
  mod: SplitFeatureModule,
  deps: SplitSessionDeps,
  current: SplitDraft,
  editId: NodeId,
  clear: () => void,
): void {
  const stored = deps.features.find((f) => f.id === editId);
  if (stored?.kind !== 'split') {
    clear();
    return;
  }
  if (!splitDraftMatchesFeature(current, stored)) {
    if (!mod.applySplitEdit(deps.runtime.store, editId, current)) {
      deps.showToast('Split could not be applied', 'warn');
      return;
    }
  }
  deps.onSelectFeature(editId);
  clear();
  deps.showToast('Split applied');
}

function commitSplitWithModule(
  mod: SplitFeatureModule,
  deps: SplitSessionDeps,
  current: SplitDraft,
  editId: NodeId | null,
  clear: () => void,
): void {
  if (editId !== null) {
    commitSplitEdit(mod, deps, current, editId, clear);
    return;
  }
  const applied = mod.applySplitDraft(deps.runtime.store, current, deps.runtime.nextId);
  if (applied === null) {
    deps.showToast('Split could not be applied', 'warn');
    return;
  }
  deps.onSelectFeature(applied.featureId);
  clear();
  deps.showToast('Split applied');
}

function dispatchSplitPreview(args: {
  readonly next: SplitDraft;
  readonly editId: NodeId | null;
  readonly seq: number;
  readonly seqRef: { current: number };
  readonly deps: SplitSessionDeps;
  readonly bodies: readonly SplittableBody[];
  readonly previewErrorRef: { current: string | null };
  readonly previewOkRef: { current: boolean };
  readonly previewPendingRef: { current: Promise<void> | null };
  readonly setPreviewVolumes: (v: SplitVolumesSummary) => void;
  readonly setPreviewError: (err: string | null) => void;
}): void {
  const { next, editId, seq, deps } = args;
  args.previewOkRef.current = false;
  const incomplete = splitToolIncomplete(next);
  if (incomplete || splitMissesBody(args.bodies, next, editId)) {
    const msg = incomplete ? null : SPLIT_MISS_MESSAGE;
    deps.rebuild.clearPreview();
    args.previewErrorRef.current = msg;
    args.setPreviewVolumes(EMPTY_VOLUMES);
    args.setPreviewError(msg);
    return;
  }
  args.previewErrorRef.current = null;
  args.setPreviewError(null);
  const list = buildSplitPreviewFeatureList(deps.features, editId, next);
  void deps.rebuild.toolPreview(list, 'preview').catch(() => undefined);
  const pending: Promise<void> = deps.rebuild
    .preview(list, 'preview')
    .then(() => {
      if (args.previewPendingRef.current === pending) args.previewPendingRef.current = null;
      if (seq !== args.seqRef.current) return;
      const parsed = readSplitPreviewVolumes(deps.rebuild, next.keep, editId ?? 'preview-split');
      args.previewErrorRef.current = parsed.error;
      args.previewOkRef.current =
        parsed.error === null && (parsed.volumes.a !== null || parsed.volumes.b !== null);
      args.setPreviewVolumes(parsed.volumes);
      args.setPreviewError(parsed.error);
    })
    .catch(() => {
      if (args.previewPendingRef.current === pending) args.previewPendingRef.current = null;
    });
  args.previewPendingRef.current = pending;
}

function useSplitPreviewState(deps: SplitSessionDeps, bodies: readonly SplittableBody[]) {
  const [draft, setDraft] = useState<SplitDraft | null>(null);
  const draftRef = useRef<SplitDraft | null>(null);
  const previewSeqRef = useRef(0);
  const previewErrorRef = useRef<string | null>(null);
  const previewOkRef = useRef(false);
  /** The latest in-flight preview rebuild, so OK can wait for it before checking the result. */
  const previewPendingRef = useRef<Promise<void> | null>(null);
  const editingIdRef = useRef<NodeId | null>(null);
  const [editingFeatureId, setEditingFeatureId] = useState<NodeId | null>(null);
  const [previewVolumes, setPreviewVolumes] = useState<SplitVolumesSummary>(EMPTY_VOLUMES);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const runPreview = useCallback(
    (next: SplitDraft) => {
      dispatchSplitPreview({
        next,
        editId: editingIdRef.current,
        seq: (previewSeqRef.current += 1),
        seqRef: previewSeqRef,
        deps,
        bodies,
        previewErrorRef,
        previewOkRef,
        previewPendingRef,
        setPreviewVolumes,
        setPreviewError,
      });
    },
    [bodies, deps],
  );

  const clear = useCallback(() => {
    previewSeqRef.current += 1;
    deps.rebuild.clearPreview();
    draftRef.current = null;
    previewErrorRef.current = null;
    previewOkRef.current = false;
    previewPendingRef.current = null;
    editingIdRef.current = null;
    setEditingFeatureId(null);
    setDraft(null);
    setPreviewVolumes(EMPTY_VOLUMES);
    setPreviewError(null);
  }, [deps.rebuild]);

  return {
    draft,
    setDraft,
    draftRef,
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
  deps: SplitSessionDeps,
  bodies: readonly SplittableBody[],
  state: ReturnType<typeof useSplitPreviewState>,
) {
  const { setDraft, draftRef, editingIdRef, setEditingFeatureId, runPreview } = state;
  const prepareOpen = useCallback(() => {
    deps.startKernel();
    void loadSplitFeature().catch(() => undefined);
    deps.onBeforeOpen();
    if (deps.runtime.store.getDocument().activeSketchId !== null) {
      deps.runtime.store.dispatch(setActiveSketchCommand(null));
    }
    deps.setAppMode('model');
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

  const openSplit = useCallback(
    (feature?: SplitFeature) => {
      if (feature) {
        prepareOpen();
        begin(splitDraftFromFeature(feature, deps.doc, deps.rebuild.getLastResult()), feature.id);
        return;
      }
      const bodyId = resolveDefaultBodyId(
        bodies,
        deps.selectedSolids,
        deps.meshes,
        deps.outlinerNodeId,
        deps.timelineFeatureId,
        deps.doc,
      );
      if (bodyId === null) {
        deps.showToast(SPLIT_DISABLED_REASON, 'warn');
        return;
      }
      prepareOpen();
      begin(
        resolveDefaultSplitDraft({
          doc: deps.doc,
          defaultBodyId: bodyId,
          bodies,
          selectedSolids: deps.selectedSolids,
          meshes: deps.meshes,
          lastRebuild: deps.rebuild.getLastResult(),
          outlinerNodeId: deps.outlinerNodeId,
          pickedSketchIds: deps.runtime.pickState.getSnapshot().pickedSketchIds,
        }),
        null,
      );
    },
    [begin, bodies, deps, prepareOpen],
  );

  return openSplit;
}

function useSplitActions(
  deps: SplitSessionDeps,
  bodies: readonly SplittableBody[],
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

  const openSplit = useSplitOpeners(deps, bodies, state);

  const runApply = useCallback(() => {
    const current = draftRef.current;
    const editId = editingIdRef.current;
    if (
      !current ||
      !canCommitSplit(
        current,
        bodies,
        deps.kernelStatus,
        previewErrorRef.current,
        editId !== null,
        previewOkRef.current,
      )
    ) {
      return;
    }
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
  }, [bodies, clear, deps, draftRef, editingIdRef, previewErrorRef, previewOkRef]);

  // OK right after typing an offset waits for the newest preview rebuild, then applies if it is clean.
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

  return { updateDraft, openSplit, applySplit, cancelSplit };
}

function useSplitPickHandler(
  deps: SplitSessionDeps,
  draftRef: { current: SplitDraft | null },
  updateDraft: (patch: Partial<SplitDraft>) => void,
) {
  return useCallback(
    (hit: ModelSelectionRef | null) => {
      const current = draftRef.current;
      if (!current) return;
      if (current.toolKind === 'face') {
        const picked = resolveSplitFacePick(
          deps.doc,
          deps.rebuild.getLastResult(),
          deps.meshes,
          hit,
        );
        if (picked.status === 'ok') {
          updateDraft({ face: picked.face, faceLabel: picked.faceLabel });
        } else if (picked.status === 'curved') {
          deps.showToast('Pick a planar face to split with', 'warn');
        } else if (picked.status === 'untagged') {
          deps.showToast('That face cannot be referenced yet', 'warn');
        }
        return;
      }
      if (current.toolKind === 'body') {
        const picked = resolveSplitBodyPick(deps.meshes, hit, current.bodyId);
        if (picked.status === 'ok') {
          updateDraft({ toolBodyId: picked.toolBodyId });
        } else if (picked.status === 'same-body') {
          deps.showToast('Pick a different body to cut with', 'warn');
        }
      }
    },
    [deps, draftRef, updateDraft],
  );
}

function useSplitDerived(
  deps: SplitSessionDeps,
  bodies: readonly SplittableBody[],
  state: ReturnType<typeof useSplitPreviewState>,
) {
  const editingFeatureId = state.editingFeatureId;
  const previewOk =
    state.previewError === null &&
    (state.previewVolumes.a !== null || state.previewVolumes.b !== null);
  const canApply = canCommitSplit(
    state.draft,
    bodies,
    deps.kernelStatus,
    state.previewError,
    editingFeatureId !== null,
    previewOk,
  );
  const draftOpen = state.draft !== null;
  const tone = splitToolPreviewTone(state.previewError);
  const externalPreview = deps.runtime.model.externalToolPreview;
  useEffect(() => {
    externalPreview.set(draftOpen ? { editingFeatureId, tone } : null);
  }, [draftOpen, editingFeatureId, externalPreview, tone]);
  useEffect(
    () => () => {
      externalPreview.set(null);
    },
    [externalPreview],
  );
  const panelBodies = useMemo<readonly SplitBodyOption[]>(
    () => buildSplitPanelBodies(bodies, deps.doc, editingFeatureId, state.draft),
    [bodies, deps.doc, editingFeatureId, state.draft],
  );
  return { editingFeatureId, canApply, panelBodies };
}

/** Split body session: eager descriptor + state, lazy SplitPanel and command module. */
export function useSplitSession(deps: SplitSessionDeps): SplitSession {
  const bodies = useMemo(
    () => listSplittableBodies(deps.doc, deps.meshes),
    [deps.doc, deps.meshes],
  );
  const sketches = useMemo(() => listSplittableSketches(deps.doc), [deps.doc]);
  const state = useSplitPreviewState(deps, bodies);
  const actions = useSplitActions(deps, bodies, state);
  const onPickHit = useSplitPickHandler(deps, state.draftRef, actions.updateDraft);
  const bridge = useMemo<CustomNumberPadBridge>(
    () =>
      createSplitNumberPadBridge({
        isOpen: () => state.draftRef.current !== null,
        getDraft: () => state.draftRef.current,
        getUnits: () => deps.runtime.store.getDocument().units,
        updateDraft: actions.updateDraft,
      }),
    [actions.updateDraft, deps.runtime, state.draftRef],
  );

  const { editingFeatureId, canApply, panelBodies } = useSplitDerived(deps, bodies, state);
  const renderPanel: SplitSession['renderPanel'] = (pad, showKeypadButton) =>
    state.draft === null
      ? null
      : buildSplitPanelElement({
          draft: state.draft,
          panelBodies,
          sketches,
          editingFeatureId,
          previewError: state.previewError,
          previewVolumes: state.previewVolumes,
          kernelStatus: deps.kernelStatus,
          doc: deps.doc,
          canApply,
          pad,
          showKeypadButton,
          updateDraft: actions.updateDraft,
          applySplit: actions.applySplit,
          cancelSplit: actions.cancelSplit,
        });

  return {
    open: state.draft !== null,
    editingFeatureId,
    toolKind: state.draft?.toolKind ?? null,
    canSplit: bodies.length > 0,
    hint: state.draft ? formatSplitHint(state.draft, deps.doc) : null,
    bridge,
    openSplit: actions.openSplit,
    onPickHit,
    applySplit: actions.applySplit,
    cancelSplit: actions.cancelSplit,
    renderPanel,
  };
}
