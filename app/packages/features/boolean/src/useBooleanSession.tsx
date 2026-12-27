import { useCallback, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  setActiveSketchCommand,
  type BooleanFeature,
  type BooleanOperation,
  type Feature,
  type FeatureHostContext,
  type HostBodyMeshView,
  type HostRebuildSummary,
  type ModelSelectionRef,
  type NodeId,
  type ProjectDocument,
  type ToolPreviewTone,
} from '@3da/core';
import type * as BooleanSessionNs from './session';
import type {
  BooleanBodyOption,
  BooleanDraft,
  BooleanPanelProps,
  BooleanPickSlot,
  BooleanPreviewStats,
} from './session';
import {
  activeContextName,
  booleanDraftMatchesFeature,
  booleanPreviewError,
  booleanToolPreviewTone,
  buildPreviewFeatures,
  collectAvailableBodies,
  computePreviewStats,
  EMPTY_PREVIEW_STATS,
  formatFallbackHint,
  isHybridBooleanDraft,
  preselectedFeatureIds,
} from './booleanSessionHelpers';

export type BooleanFeatureApi = typeof BooleanSessionNs;

export type BooleanFeatureBridge = {
  readonly load: () => Promise<BooleanFeatureApi>;
  readonly getLoaded: () => BooleanFeatureApi | null;
  readonly renderPanel: (props: BooleanPanelProps) => ReactElement;
  readonly runHybridBoolean?:
    ((draft: BooleanDraft, bodies: readonly BooleanBodyOption[]) => Promise<void>) | undefined;
};

export type BooleanFeatureSessionDeps = {
  readonly host: FeatureHostContext;
  readonly doc: ProjectDocument;
  readonly features: readonly Feature[];
  readonly meshes: readonly HostBodyMeshView[];
  readonly lastResult: HostRebuildSummary | null;
  readonly previewResult: HostRebuildSummary | null;
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly isDesktopInput: boolean;
  readonly onBeforeOpen: () => void;
  readonly onSelectFeature: (featureId: NodeId | null) => void;
  readonly featureBridge: BooleanFeatureBridge;
};

export type BooleanSession = {
  readonly open: boolean;
  readonly canOpen: boolean;
  readonly statusHint: string;
  readonly openBoolean: (feature?: BooleanFeature) => void;
  readonly pickBody: (featureId: NodeId) => void;
  readonly applyBoolean: () => void;
  readonly cancelBoolean: () => void;
  /** The Boolean row being re-edited, or null for a new Boolean. */
  readonly editingFeatureId: NodeId | null;
  /** Tone of the whole-result ghost while the draft can preview, else null. */
  readonly toolPreviewTone: ToolPreviewTone | null;
  readonly renderPanel: () => ReactElement | null;
};

function syncDraftPreview(
  mod: BooleanFeatureApi,
  deps: BooleanFeatureSessionDeps,
  next: BooleanDraft,
  editingId: NodeId | null,
  bodies: readonly BooleanBodyOption[],
  pendingRef: { current: Promise<void> | null },
): void {
  if (isHybridBooleanDraft(next, bodies)) {
    pendingRef.current = null;
    deps.host.kernel.clearPreview();
    return;
  }
  const previewFeat = mod.buildBooleanPreviewFeature(next, editingId);
  if (previewFeat === null) {
    pendingRef.current = null;
    deps.host.kernel.clearPreview();
    return;
  }
  const list = buildPreviewFeatures(deps.features, editingId, previewFeat);
  void deps.host.kernel.toolPreview(list, 'preview').catch(() => undefined);
  const pending: Promise<void> = deps.host.kernel
    .preview(list, 'preview')
    .then(() => {
      if (pendingRef.current === pending) pendingRef.current = null;
    })
    .catch(() => {
      if (pendingRef.current === pending) pendingRef.current = null;
    });
  pendingRef.current = pending;
}

function prepareOpenContext(deps: BooleanFeatureSessionDeps): void {
  deps.onBeforeOpen();
  deps.host.kernel.startKernel();
  deps.host.document.toolManager.deactivate({ force: 'discard' });
  if (deps.host.document.getDocument().activeSketchId !== null) {
    deps.host.document.store.applyTransient(setActiveSketchCommand(null));
  }
  deps.host.viewport.setIsoCamera();
  deps.host.viewport.setAppMode('model');
}

function runWithBooleanMod(
  bridge: BooleanFeatureBridge,
  fn: (mod: BooleanFeatureApi) => void,
): void {
  const loaded = bridge.getLoaded();
  if (loaded) fn(loaded);
  else void bridge.load().then(fn, () => undefined);
}

function useBooleanLifecycle(
  deps: BooleanFeatureSessionDeps,
  bodies: readonly BooleanBodyOption[],
  editingFeatureId: NodeId | null,
  setEditingFeatureId: (id: NodeId | null) => void,
  activePickSlot: BooleanPickSlot,
  setActivePickSlot: (slot: BooleanPickSlot) => void,
  draftRef: { current: BooleanDraft | null },
  setDraft: (next: BooleanDraft | null) => void,
) {
  const openTokenRef = useRef(0);
  const pendingRef = useRef<Promise<void> | null>(null);

  const commitDraftState = useCallback(
    (mod: BooleanFeatureApi, next: BooleanDraft, editingId: NodeId | null) => {
      draftRef.current = next;
      setDraft(next);
      syncDraftPreview(mod, deps, next, editingId, bodies, pendingRef);
    },
    [bodies, deps, draftRef, setDraft],
  );

  const openBoolean = useCallback(
    (feature?: BooleanFeature) => {
      if (!feature && bodies.length < 2) {
        deps.host.toast.show('Boolean needs two solid bodies', 'warn');
        return;
      }
      prepareOpenContext(deps);
      const token = (openTokenRef.current += 1);
      runWithBooleanMod(deps.featureBridge, (mod) => {
        if (token !== openTokenRef.current) return;
        const editingId = feature?.id ?? null;
        const next = feature
          ? mod.draftFromBooleanFeature(feature)
          : mod.defaultBooleanDraft(
              preselectedFeatureIds(deps.selectedSolids, deps.meshes),
              bodies.map((b) => b.featureId),
            );
        setEditingFeatureId(editingId);
        setActivePickSlot(next.targetBodyId === null ? 'target' : 'tool');
        commitDraftState(mod, next, editingId);
      });
    },
    [bodies, commitDraftState, deps, setActivePickSlot, setEditingFeatureId],
  );

  const cancelBoolean = useCallback(() => {
    openTokenRef.current += 1;
    pendingRef.current = null;
    deps.host.kernel.clearPreview();
    draftRef.current = null;
    setDraft(null);
    setEditingFeatureId(null);
  }, [deps.host.kernel, draftRef, setDraft, setEditingFeatureId]);

  const withDraft = useCallback(
    (updater: (mod: BooleanFeatureApi, current: BooleanDraft) => BooleanDraft) => {
      if (!draftRef.current) return;
      runWithBooleanMod(deps.featureBridge, (mod) => {
        const latest = draftRef.current;
        if (!latest) return;
        commitDraftState(mod, updater(mod, latest), editingFeatureId);
      });
    },
    [commitDraftState, deps.featureBridge, draftRef, editingFeatureId],
  );

  const pickBody = useCallback(
    (featureId: NodeId) => {
      if (!draftRef.current) return;
      const slot = activePickSlot;
      withDraft((mod, current) => {
        const next = mod.applyBodyPick(current, featureId, slot);
        if (next.targetBodyId !== null && slot === 'target') setActivePickSlot('tool');
        return next;
      });
    },
    [activePickSlot, draftRef, setActivePickSlot, withDraft],
  );

  return { openBoolean, cancelBoolean, withDraft, pickBody, pendingRef };
}

type BuildBooleanPanelArgs = {
  readonly deps: BooleanFeatureSessionDeps;
  readonly draft: BooleanDraft | null;
  readonly bodies: readonly BooleanBodyOption[];
  readonly editingFeature: BooleanFeature | null;
  readonly activePickSlot: BooleanPickSlot;
  readonly previewStats: BooleanPreviewStats;
  readonly canApply: boolean;
  readonly withDraft: (
    updater: (mod: BooleanFeatureApi, current: BooleanDraft) => BooleanDraft,
  ) => void;
  readonly setActivePickSlot: (slot: BooleanPickSlot) => void;
  readonly applyBoolean: () => void;
  readonly cancelBoolean: () => void;
};

function buildBooleanPanelElement(args: BuildBooleanPanelArgs): ReactElement | null {
  const { draft, deps, editingFeature, bodies, previewStats, canApply } = args;
  if (!draft) return null;
  const loaded = deps.featureBridge.getLoaded();
  const featureLabel =
    editingFeature?.name ?? (loaded ? loaded.nextBooleanFeatureName(deps.doc) : 'Boolean');
  return deps.featureBridge.renderPanel({
    contextName: activeContextName(deps.doc),
    featureLabel,
    draft,
    bodies,
    activePickSlot: args.activePickSlot,
    previewStats,
    canApply,
    isDesktopInput: deps.isDesktopInput,
    onOperation: (operation: BooleanOperation) => {
      args.withDraft((_, current) => ({ ...current, operation }));
    },
    onClearTarget: () => {
      args.setActivePickSlot('target');
      args.withDraft((mod, current) => mod.clearTargetBody(current));
    },
    onRemoveTool: (bodyId: NodeId) => {
      args.setActivePickSlot('tool');
      args.withDraft((mod, current) => mod.removeToolBody(current, bodyId));
    },
    onSetPickSlot: args.setActivePickSlot,
    onKeepTools: (keepTools: boolean) => {
      args.withDraft((_, current) => ({ ...current, keepTools }));
    },
    onClearanceMm: (clearanceMm: number) => {
      args.withDraft((_, current) => ({ ...current, clearanceMm }));
    },
    isHybrid: isHybridBooleanDraft(draft, bodies),
    onApply: args.applyBoolean,
    onCancel: args.cancelBoolean,
  });
}

function useBooleanCommit(
  deps: BooleanFeatureSessionDeps,
  bodies: readonly BooleanBodyOption[],
  draftRef: { readonly current: BooleanDraft | null },
  pendingRef: { readonly current: Promise<void> | null },
  canApply: boolean,
  editingFeatureId: NodeId | null,
  previewStats: BooleanPreviewStats,
  cancelBoolean: () => void,
): () => void {
  return useCallback(() => {
    if (!draftRef.current || !canApply) return;
    const commit = (): void => {
      const current = draftRef.current;
      if (!current) return;
      if (isHybridBooleanDraft(current, bodies)) {
        if (!deps.featureBridge.runHybridBoolean) {
          deps.host.toast.show('Hybrid Boolean runner is unavailable.', 'warn');
          return;
        }
        cancelBoolean();
        void deps.featureBridge.runHybridBoolean(current, bodies).catch((err: unknown) => {
          deps.host.toast.show(
            err instanceof Error ? err.message : 'Hybrid Boolean failed.',
            'warn',
          );
        });
        return;
      }
      const failed = booleanPreviewError(
        deps.host.kernel.getPreviewResult(),
        editingFeatureId,
        current.operation,
      );
      if (failed !== null) {
        deps.host.toast.show(failed, 'warn');
        return;
      }
      runWithBooleanMod(deps.featureBridge, (mod) => {
        const stored = deps.features.find((f) => f.id === editingFeatureId);
        if (stored?.kind === 'boolean' && booleanDraftMatchesFeature(current, stored)) {
          deps.onSelectFeature(stored.id);
          cancelBoolean();
          return;
        }
        const applied = mod.applyBooleanDraft(
          deps.host.document.store,
          current,
          deps.host.document.nextId,
          editingFeatureId,
        );
        if (!applied) {
          deps.host.toast.show('Boolean could not be applied', 'warn');
          return;
        }
        deps.onSelectFeature(applied.featureId);
        cancelBoolean();
        if (previewStats.status === 'warning' && previewStats.message) {
          deps.host.toast.show(previewStats.message, 'warn');
        } else {
          deps.host.toast.show(`${applied.name} applied`);
        }
      });
    };
    const pending = pendingRef.current;
    if (pending) void pending.then(commit);
    else commit();
  }, [bodies, canApply, cancelBoolean, deps, draftRef, editingFeatureId, pendingRef, previewStats]);
}

/** Feature-owned Part Boolean session consuming `FeatureHostContext`. */
export function useBooleanFeatureSession(deps: BooleanFeatureSessionDeps): BooleanSession {
  const [draft, setDraft] = useState<BooleanDraft | null>(null);
  const draftRef = useRef<BooleanDraft | null>(null);
  const [editingFeatureId, setEditingFeatureId] = useState<NodeId | null>(null);
  const [activePickSlot, setActivePickSlot] = useState<BooleanPickSlot>('target');
  const editingFeature = useMemo(() => {
    const found = editingFeatureId ? deps.features.find((f) => f.id === editingFeatureId) : null;
    return found?.kind === 'boolean' ? found : null;
  }, [deps.features, editingFeatureId]);
  const bodies = useMemo(
    () =>
      collectAvailableBodies(deps.doc, deps.features, deps.meshes, deps.lastResult, editingFeature),
    [deps.doc, deps.features, deps.meshes, deps.lastResult, editingFeature],
  );
  const { openBoolean, cancelBoolean, withDraft, pickBody, pendingRef } = useBooleanLifecycle(
    deps,
    bodies,
    editingFeatureId,
    setEditingFeatureId,
    activePickSlot,
    setActivePickSlot,
    draftRef,
    setDraft,
  );
  const previewStats = draft
    ? computePreviewStats(draft, bodies, deps.previewResult, editingFeatureId)
    : EMPTY_PREVIEW_STATS(bodies.length);
  const canApply = Boolean(
    draft && draft.targetBodyId && draft.toolBodyIds.length > 0 && previewStats.status !== 'error',
  );
  const applyBoolean = useBooleanCommit(
    deps,
    bodies,
    draftRef,
    pendingRef,
    canApply,
    editingFeatureId,
    previewStats,
    cancelBoolean,
  );
  const toolPreviewTone = booleanToolPreviewTone(draft, previewStats);
  const loadedMod = deps.featureBridge.getLoaded();
  const statusHint = draft
    ? loadedMod
      ? loadedMod.formatBooleanStatusHint(draft, bodies)
      : formatFallbackHint(draft, bodies)
    : '';
  const panelArgs: BuildBooleanPanelArgs = {
    deps,
    draft,
    bodies,
    editingFeature,
    activePickSlot,
    previewStats,
    canApply,
    withDraft,
    setActivePickSlot,
    applyBoolean,
    cancelBoolean,
  };
  return {
    open: draft !== null,
    canOpen: bodies.length >= 2,
    statusHint,
    openBoolean,
    pickBody,
    applyBoolean,
    cancelBoolean,
    editingFeatureId,
    toolPreviewTone,
    renderPanel: () => buildBooleanPanelElement(panelArgs),
  };
}
