import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  setActiveSketchCommand,
  type Feature,
  type LinearPatternFeature,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { ModelSelectionRef } from '@3da/render';
import {
  defaultPatternDraft,
  validatePatternDraft,
  type PatternDraft,
} from '../../../features/pattern/src/index';
import { PATTERN_DISABLED_REASON } from '../../../features/pattern/src/manifest';
import type { BodyMeshView, RebuildController } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge, useNumberPadControls } from '../useSketchNumberPad';
import {
  getLoadedPatternFeature,
  loadPatternFeature,
  type PatternFeatureModule,
} from './patternFeatureLoader';
import { createPatternNumberPadBridge } from './patternNumberPad';
import { buildPatternPanelElement } from './PatternSessionPanel';
import {
  PATTERN_PREVIEW_ID,
  buildPatternPreviewFeatureList,
  canCommitPattern,
  formatPatternHint,
  listPatternableBodies,
  patternDraftFromFeature,
  patternDraftMatchesFeature,
  patternToolPreviewTone,
  readPatternPreviewResult,
  resolveDefaultPatternBodyId,
  resolvePatternEdgePick,
} from './patternSessionHelpers';

export type PatternSessionDeps = {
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

export type PatternSession = {
  readonly open: boolean;
  readonly editingFeatureId: NodeId | null;
  readonly canPattern: boolean;
  readonly hint: string | null;
  readonly bridge: CustomNumberPadBridge;
  readonly openPattern: (feature?: LinearPatternFeature) => void;
  readonly onPickEdgeHit: (hit: ModelSelectionRef | null) => void;
  readonly applyPattern: () => void;
  readonly cancelPattern: () => boolean;
  readonly renderPanel: (
    pad: ReturnType<typeof useNumberPadControls>,
    showKeypadButton: boolean | undefined,
  ) => ReactElement | null;
};

function commitPatternEdit(
  mod: PatternFeatureModule,
  deps: PatternSessionDeps,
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
    if (!mod.applyPatternEdit(deps.runtime.store, editId, current, deps.runtime.nextId)) {
      deps.showToast('Linear pattern could not be applied', 'warn');
      return;
    }
  }
  deps.onSelectFeature(editId);
  clear();
  deps.showToast('Linear pattern applied');
}

function commitPatternWithModule(
  mod: PatternFeatureModule,
  deps: PatternSessionDeps,
  current: PatternDraft,
  editId: NodeId | null,
  clear: () => void,
): void {
  if (editId !== null) {
    commitPatternEdit(mod, deps, current, editId, clear);
    return;
  }
  const applied = mod.applyPatternDraft(deps.runtime.store, current, deps.runtime.nextId);
  if (applied === null) {
    deps.showToast('Linear pattern could not be applied', 'warn');
    return;
  }
  deps.onSelectFeature(applied.featureId);
  clear();
  deps.showToast('Linear pattern applied');
}

function dispatchPatternPreview(args: {
  readonly next: PatternDraft;
  readonly editId: NodeId | null;
  readonly seq: number;
  readonly seqRef: { current: number };
  readonly deps: PatternSessionDeps;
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
    deps.rebuild.clearPreview();
    args.previewErrorRef.current = validationError;
    args.setPreviewWarning(null);
    args.setPreviewError(validationError);
    return;
  }
  args.previewErrorRef.current = null;
  args.setPreviewError(null);
  const list = buildPatternPreviewFeatureList(deps.features, editId, next);
  void deps.rebuild.toolPreview(list, 'preview').catch(() => undefined);
  const pending: Promise<void> = deps.rebuild
    .preview(list, 'preview')
    .then(() => {
      if (args.previewPendingRef.current === pending) args.previewPendingRef.current = null;
      if (seq !== args.seqRef.current) return;
      const parsed = readPatternPreviewResult(deps.rebuild, editId ?? PATTERN_PREVIEW_ID);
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

function usePatternPreviewState(deps: PatternSessionDeps) {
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
    deps.rebuild.clearPreview();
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
  }, [deps.rebuild]);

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
  deps: PatternSessionDeps,
  state: ReturnType<typeof usePatternPreviewState>,
): void {
  const prepare = () => {
    deps.startKernel();
    void loadPatternFeature().catch(() => undefined);
    deps.onBeforeOpen();
    if (deps.runtime.store.getDocument().activeSketchId !== null) {
      deps.runtime.store.dispatch(setActiveSketchCommand(null));
    }
    deps.setAppMode('model');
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
  const bodyId = resolveDefaultPatternBodyId(
    bodies,
    deps.selectedSolids,
    deps.meshes,
    deps.outlinerNodeId,
    deps.timelineFeatureId,
    deps.doc,
  );
  if (bodyId === null) {
    deps.showToast(PATTERN_DISABLED_REASON, 'warn');
    return;
  }
  prepare();
  state.editingIdRef.current = null;
  state.setEditingFeatureId(null);
  const next = defaultPatternDraft(bodyId);
  state.draftRef.current = next;
  state.setDraft(next);
  state.runPreview(next);
}

function applyLoadedOrLazyPattern(
  deps: PatternSessionDeps,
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
  const loaded = getLoadedPatternFeature();
  if (loaded) {
    commitPatternWithModule(loaded, deps, current, editId, state.clear);
    return;
  }
  if (applyingRef.current) return;
  applyingRef.current = true;
  void loadPatternFeature().then(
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
      deps.showToast('Linear pattern tool could not be loaded', 'warn');
    },
  );
}

function usePatternActions(
  deps: PatternSessionDeps,
  bodies: ReturnType<typeof listPatternableBodies>,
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
      openExistingOrNewPattern(feature, bodies, deps, state);
    },
    [bodies, deps, state],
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

/** Linear pattern session: eager descriptor + state, lazy PatternPanel and command module. */
export function usePatternSession(deps: PatternSessionDeps): PatternSession {
  const bodies = useMemo(
    () => listPatternableBodies(deps.doc, deps.meshes),
    [deps.doc, deps.meshes],
  );
  const state = usePatternPreviewState(deps);
  const actions = usePatternActions(deps, bodies, state);
  const bridge = useMemo<CustomNumberPadBridge>(
    () =>
      createPatternNumberPadBridge({
        isOpen: () => state.draftRef.current !== null,
        getDraft: () => state.draftRef.current,
        getUnits: () => deps.runtime.store.getDocument().units,
        updateDraft: actions.updateDraft,
      }),
    [actions.updateDraft, deps.runtime, state.draftRef],
  );
  const editingFeatureId = state.editingFeatureId;
  const canApply = canCommitPattern(
    state.draft,
    deps.kernelStatus,
    state.previewError,
    state.previewOk,
  );
  const tone = patternToolPreviewTone(state.previewError);
  const externalPreview = deps.runtime.model.externalToolPreview;
  const draftOpen = state.draft !== null;
  useEffect(() => {
    externalPreview.set(draftOpen ? { editingFeatureId, tone } : null);
  }, [draftOpen, editingFeatureId, externalPreview, tone]);
  useEffect(
    () => () => {
      externalPreview.set(null);
    },
    [externalPreview],
  );

  const onPickEdgeHit = useCallback(
    (hit: ModelSelectionRef | null) => {
      if (state.draftRef.current === null) return;
      const picked = resolvePatternEdgePick(deps.doc, deps.meshes, hit);
      if (picked.status === 'ok') {
        actions.updateDraft({ customDir: { dir: picked.dir, label: picked.label }, flip: false });
      } else if (picked.status === 'curved') {
        deps.showToast('Pick a straight edge for direction', 'warn');
      }
    },
    [actions, deps, state.draftRef],
  );

  const renderPanel: PatternSession['renderPanel'] = (pad, showKeypadButton) =>
    state.draft === null
      ? null
      : buildPatternPanelElement({
          draft: state.draft,
          panelBodies: bodies,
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
        });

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
    renderPanel,
  };
}
