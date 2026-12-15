import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  setActiveSketchCommand,
  type Feature,
  type FeatureHostContext,
  type HostBodyMeshView,
  type LinearPatternFeature,
  type ModelSelectionRef,
  type NodeId,
  type ProjectDocument,
  type ToolPreviewTone,
} from '@3da/core';
import {
  defaultFeaturePatternDraft,
  defaultPatternDraft,
  validatePatternDraft,
} from './applyPattern';
import type * as PatternFeatureIndex from './index';
import { PATTERN_DISABLED_REASON, type PatternDraft } from './manifest';
import type {
  PatternAxisNodeOption,
  PatternBodyOption,
  PatternFeatureOption,
} from './PatternPanel';
import {
  PATTERN_PREVIEW_ID,
  buildPatternPreviewFeatureList,
  canCommitPattern,
  formatPatternHint,
  listPatternAxisOptions,
  listPatternableBodies,
  listPatternableFeatures,
  patternDraftFromFeature,
  patternDraftMatchesFeature,
  patternToolPreviewTone,
  readPatternPreviewResult,
  resolveDefaultFeatureSeed,
  resolveDefaultPatternBodyId,
} from './patternSessionHelpers';

export type PatternFeatureApi = Pick<
  typeof PatternFeatureIndex,
  'applyPatternDraft' | 'applyPatternEdit'
>;

export type PatternFeatureBridge = {
  readonly load: () => Promise<PatternFeatureApi>;
  readonly getLoaded: () => PatternFeatureApi | null;
  readonly renderPanel: (args: {
    readonly draft: PatternDraft;
    readonly panelBodies: readonly PatternBodyOption[];
    readonly panelFeatures: readonly PatternFeatureOption[];
    readonly axisOptions: readonly PatternAxisNodeOption[];
    readonly editingFeatureId: NodeId | null;
    readonly previewWarning: string | null;
    readonly previewError: string | null;
    readonly doc: ProjectDocument;
    readonly canApply: boolean;
    readonly pad: unknown;
    readonly showKeypadButton: boolean | undefined;
    readonly updateDraft: (patch: Partial<PatternDraft>) => void;
    readonly applyPattern: () => void;
    readonly cancelPattern: () => boolean;
  }) => ReactElement | null;
};

export type PatternSessionAdapters<TBridge = unknown> = {
  readonly resolveViewportPatch: (
    current: PatternDraft,
    hit: ModelSelectionRef | null,
  ) => Partial<PatternDraft> | null;
  readonly createNumberPadBridge: (args: {
    readonly isOpen: () => boolean;
    readonly getDraft: () => PatternDraft | null;
    readonly updateDraft: (patch: Partial<PatternDraft>) => void;
  }) => TBridge;
  readonly syncExternalPreview: (
    draftOpen: boolean,
    editingFeatureId: NodeId | null,
    tone: ToolPreviewTone | null,
  ) => void;
};

export type PatternFeatureSessionDeps<TBridge = unknown> = {
  readonly host: FeatureHostContext;
  readonly doc: ProjectDocument;
  readonly features: readonly Feature[];
  readonly meshes: readonly HostBodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly outlinerNodeId: NodeId | null;
  readonly timelineFeatureId: NodeId | null;
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly onBeforeOpen: () => void;
  readonly onSelectFeature: (id: NodeId) => void;
  readonly featureBridge: PatternFeatureBridge;
  readonly adapters: PatternSessionAdapters<TBridge>;
};

function patternAppliedToast(draft: PatternDraft): string {
  if (draft.targetKind === 'features') {
    if (draft.arrangement === 'circular') return 'Circular feature pattern applied';
    if (draft.arrangement === 'grid') return 'Grid feature pattern applied';
    return 'Feature pattern applied';
  }
  if (draft.arrangement === 'circular') return 'Circular pattern applied';
  if (draft.arrangement === 'grid') return 'Grid pattern applied';
  return 'Linear pattern applied';
}

function commitPatternEdit(
  mod: PatternFeatureApi,
  deps: PatternFeatureSessionDeps,
  current: PatternDraft,
  editId: NodeId,
  clear: () => void,
): void {
  const stored = deps.features.find((f) => f.id === editId);
  if (stored?.kind !== 'linear-pattern') {
    clear();
    return;
  }
  if (!patternDraftMatchesFeature(current, stored)) {
    if (
      !mod.applyPatternEdit(deps.host.document.store, editId, current, deps.host.document.nextId)
    ) {
      deps.host.toast.show('Pattern could not be applied', 'warn');
      return;
    }
  }
  deps.onSelectFeature(editId);
  clear();
  deps.host.toast.show(patternAppliedToast(current));
}

function commitPatternWithModule(
  mod: PatternFeatureApi,
  deps: PatternFeatureSessionDeps,
  current: PatternDraft,
  editId: NodeId | null,
  clear: () => void,
): void {
  if (editId !== null) {
    commitPatternEdit(mod, deps, current, editId, clear);
    return;
  }
  const applied = mod.applyPatternDraft(
    deps.host.document.store,
    current,
    deps.host.document.nextId,
  );
  if (applied === null) {
    deps.host.toast.show('Pattern could not be applied', 'warn');
    return;
  }
  deps.onSelectFeature(applied.featureId);
  clear();
  deps.host.toast.show(patternAppliedToast(current));
}

function dispatchPatternPreview(args: {
  readonly next: PatternDraft;
  readonly editId: NodeId | null;
  readonly seq: number;
  readonly seqRef: { current: number };
  readonly deps: PatternFeatureSessionDeps;
  readonly previewErrorRef: { current: string | null };
  readonly previewOkRef: { current: boolean };
  readonly setPreviewOk: (ok: boolean) => void;
  readonly previewPendingRef: { current: Promise<void> | null };
  readonly setPreviewWarning: (msg: string | null) => void;
  readonly setPreviewError: (msg: string | null) => void;
}): void {
  const { next, editId, seq, deps } = args;
  args.previewOkRef.current = false;
  args.setPreviewOk(false);
  const validationError = validatePatternDraft(next);
  if (validationError !== null) {
    deps.host.kernel.clearPreview();
    args.previewErrorRef.current = validationError;
    args.setPreviewWarning(null);
    args.setPreviewError(validationError);
    return;
  }
  args.previewErrorRef.current = null;
  args.setPreviewError(null);
  const list = buildPatternPreviewFeatureList(deps.features, editId, next);
  void deps.host.kernel.toolPreview(list, 'preview').catch(() => undefined);
  const pending: Promise<void> = deps.host.kernel
    .preview(list, 'preview')
    .then(() => {
      if (args.previewPendingRef.current === pending) args.previewPendingRef.current = null;
      if (seq !== args.seqRef.current) return;
      const parsed = readPatternPreviewResult(deps.host.kernel, editId ?? PATTERN_PREVIEW_ID);
      args.previewErrorRef.current = parsed.error;
      args.previewOkRef.current = parsed.ok;
      args.setPreviewOk(parsed.ok);
      args.setPreviewWarning(parsed.warning);
      args.setPreviewError(parsed.error);
    })
    .catch(() => {
      if (args.previewPendingRef.current === pending) args.previewPendingRef.current = null;
    });
  args.previewPendingRef.current = pending;
}

function usePatternPreviewState(deps: PatternFeatureSessionDeps) {
  const [draft, setDraft] = useState<PatternDraft | null>(null);
  const draftRef = useRef<PatternDraft | null>(null);
  const previewSeqRef = useRef(0);
  const previewErrorRef = useRef<string | null>(null);
  const previewOkRef = useRef(false);
  const [previewOk, setPreviewOk] = useState(false);
  const previewPendingRef = useRef<Promise<void> | null>(null);
  const editingIdRef = useRef<NodeId | null>(null);
  const [editingFeatureId, setEditingFeatureId] = useState<NodeId | null>(null);
  const [previewWarning, setPreviewWarning] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const runPreview = useCallback(
    (next: PatternDraft) => {
      dispatchPatternPreview({
        next,
        editId: editingIdRef.current,
        seq: (previewSeqRef.current += 1),
        seqRef: previewSeqRef,
        deps,
        previewErrorRef,
        previewOkRef,
        setPreviewOk,
        previewPendingRef,
        setPreviewWarning,
        setPreviewError,
      });
    },
    [deps],
  );

  const clear = useCallback(() => {
    previewSeqRef.current += 1;
    deps.host.kernel.clearPreview();
    draftRef.current = null;
    previewErrorRef.current = null;
    previewOkRef.current = false;
    setPreviewOk(false);
    previewPendingRef.current = null;
    editingIdRef.current = null;
    setEditingFeatureId(null);
    setDraft(null);
    setPreviewWarning(null);
    setPreviewError(null);
  }, [deps.host.kernel]);

  return {
    draft,
    setDraft,
    draftRef,
    previewWarning,
    previewError,
    previewErrorRef,
    previewOk,
    previewOkRef,
    previewPendingRef,
    editingIdRef,
    editingFeatureId,
    setEditingFeatureId,
    runPreview,
    clear,
  };
}

function openExistingOrNewPattern(
  feature: LinearPatternFeature | undefined,
  bodies: ReturnType<typeof listPatternableBodies>,
  patternableFeatures: ReturnType<typeof listPatternableFeatures>,
  deps: PatternFeatureSessionDeps,
  state: ReturnType<typeof usePatternPreviewState>,
): void {
  const prepare = () => {
    deps.host.kernel.startKernel();
    void deps.featureBridge.load().catch(() => undefined);
    deps.onBeforeOpen();
    if (deps.host.document.getDocument().activeSketchId !== null) {
      deps.host.document.store.applyTransient(setActiveSketchCommand(null));
    }
    deps.host.viewport.setAppMode('model');
  };
  if (feature) {
    prepare();
    state.editingIdRef.current = feature.id;
    state.setEditingFeatureId(feature.id);
    const next = patternDraftFromFeature(feature);
    state.draftRef.current = next;
    state.setDraft(next);
    state.runPreview(next);
    return;
  }
  const featureSeed = resolveDefaultFeatureSeed(patternableFeatures, deps.timelineFeatureId);
  const bodyId =
    featureSeed?.hostBodyId ??
    resolveDefaultPatternBodyId(
      bodies,
      deps.selectedSolids,
      deps.meshes,
      deps.outlinerNodeId,
      deps.timelineFeatureId,
      deps.doc,
    );
  if (bodyId === null) {
    deps.host.toast.show(PATTERN_DISABLED_REASON, 'warn');
    return;
  }
  prepare();
  state.editingIdRef.current = null;
  state.setEditingFeatureId(null);
  const next = featureSeed
    ? defaultFeaturePatternDraft(featureSeed.hostBodyId, [featureSeed.id])
    : defaultPatternDraft(bodyId);
  state.draftRef.current = next;
  state.setDraft(next);
  state.runPreview(next);
}

function applyLoadedOrLazyPattern(
  deps: PatternFeatureSessionDeps,
  state: ReturnType<typeof usePatternPreviewState>,
  applyingRef: { current: boolean },
): void {
  const current = state.draftRef.current;
  const editId = state.editingIdRef.current;
  if (
    !canCommitPattern(
      current,
      deps.kernelStatus,
      state.previewErrorRef.current,
      state.previewOkRef.current,
    ) ||
    !current
  ) {
    return;
  }
  const loaded = deps.featureBridge.getLoaded();
  if (loaded) {
    commitPatternWithModule(loaded, deps, current, editId, state.clear);
    return;
  }
  if (applyingRef.current) return;
  applyingRef.current = true;
  void deps.featureBridge.load().then(
    (mod) => {
      applyingRef.current = false;
      if (state.draftRef.current !== null) {
        commitPatternWithModule(
          mod,
          deps,
          state.draftRef.current,
          state.editingIdRef.current,
          state.clear,
        );
      }
    },
    () => {
      applyingRef.current = false;
      deps.host.toast.show('Pattern tool could not be loaded', 'warn');
    },
  );
}

function usePatternActions(
  deps: PatternFeatureSessionDeps,
  bodies: ReturnType<typeof listPatternableBodies>,
  patternableFeatures: ReturnType<typeof listPatternableFeatures>,
  state: ReturnType<typeof usePatternPreviewState>,
) {
  const applyingRef = useRef(false);
  const { setDraft, draftRef, previewPendingRef, runPreview, clear } = state;

  const updateDraft = useCallback(
    (patch: Partial<PatternDraft>) => {
      if (draftRef.current === null) return;
      const next: PatternDraft = { ...draftRef.current, ...patch };
      draftRef.current = next;
      setDraft(next);
      runPreview(next);
    },
    [draftRef, runPreview, setDraft],
  );

  const openPattern = useCallback(
    (feature?: LinearPatternFeature) => {
      openExistingOrNewPattern(feature, bodies, patternableFeatures, deps, state);
    },
    [bodies, deps, patternableFeatures, state],
  );

  const runApply = useCallback(() => {
    applyLoadedOrLazyPattern(deps, state, applyingRef);
  }, [deps, state]);

  const applyPattern = useCallback(() => {
    const pending = previewPendingRef.current;
    if (pending === null) {
      runApply();
      return;
    }
    void pending.then(applyPattern);
  }, [previewPendingRef, runApply]);

  const cancelPattern = useCallback((): boolean => {
    if (draftRef.current === null) return false;
    clear();
    return true;
  }, [clear, draftRef]);

  return { updateDraft, openPattern, applyPattern, cancelPattern };
}

function usePatternExternalPreviewSync(
  syncExternalPreview: PatternSessionAdapters['syncExternalPreview'],
  draftOpen: boolean,
  editingFeatureId: NodeId | null,
  previewError: string | null,
): void {
  const tone = patternToolPreviewTone(previewError);
  const ownedRef = useRef(false);
  const syncRef = useRef(syncExternalPreview);
  syncRef.current = syncExternalPreview;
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

/** Feature-owned Pattern session consuming `FeatureHostContext`. */
export function usePatternFeatureSession<TBridge = unknown>(
  deps: PatternFeatureSessionDeps<TBridge>,
) {
  const bodies = useMemo(
    () => listPatternableBodies(deps.doc, deps.meshes),
    [deps.doc, deps.meshes],
  );
  const state = usePatternPreviewState(deps);
  const editingFeatureId = state.editingFeatureId;
  const patternableFeatures = useMemo(
    () => listPatternableFeatures(deps.doc, deps.meshes, editingFeatureId),
    [deps.doc, deps.meshes, editingFeatureId],
  );
  const axisOptions = useMemo(() => listPatternAxisOptions(deps.doc), [deps.doc]);
  const actions = usePatternActions(deps, bodies, patternableFeatures, state);
  const bridge = useMemo<TBridge>(
    () =>
      deps.adapters.createNumberPadBridge({
        isOpen: () => state.draftRef.current !== null,
        getDraft: () => state.draftRef.current,
        updateDraft: actions.updateDraft,
      }),
    [actions.updateDraft, deps.adapters, state.draftRef],
  );
  const canApply = canCommitPattern(
    state.draft,
    deps.kernelStatus,
    state.previewError,
    state.previewOk,
  );
  const draftOpen = state.draft !== null;
  usePatternExternalPreviewSync(
    deps.adapters.syncExternalPreview,
    draftOpen,
    editingFeatureId,
    state.previewError,
  );

  const onPickEdgeHit = useCallback(
    (hit: ModelSelectionRef | null) => {
      const current = state.draftRef.current;
      if (current === null) return;
      const patch = deps.adapters.resolveViewportPatch(current, hit);
      if (patch) actions.updateDraft(patch);
    },
    [actions, deps.adapters, state.draftRef],
  );

  return {
    open: draftOpen,
    editingFeatureId,
    canPattern: bodies.length > 0,
    hint: state.draft ? formatPatternHint(state.draft, deps.doc) : null,
    bridge,
    openPattern: actions.openPattern,
    onPickEdgeHit,
    applyPattern: actions.applyPattern,
    cancelPattern: actions.cancelPattern,
    renderPanel: (pad: unknown, showKeypadButton: boolean | undefined) =>
      state.draft === null
        ? null
        : deps.featureBridge.renderPanel({
            draft: state.draft,
            panelBodies: bodies,
            panelFeatures: patternableFeatures,
            axisOptions,
            editingFeatureId,
            previewWarning: state.previewWarning,
            previewError: state.previewError,
            doc: deps.doc,
            canApply,
            pad,
            showKeypadButton,
            updateDraft: actions.updateDraft,
            applyPattern: actions.applyPattern,
            cancelPattern: actions.cancelPattern,
          }),
  };
}
