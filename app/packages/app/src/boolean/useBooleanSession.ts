import { createElement, useCallback, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  setActiveSketchCommand,
  type BooleanFeature,
  type BooleanOperation,
  type Feature,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef, ToolPreviewTone } from '@3da/render';
import { defaultIsoCamera } from '../../../features/view-cube/src/index';
import type {
  BooleanBodyOption,
  BooleanDraft,
  BooleanPickSlot,
  BooleanPreviewStats,
} from '../../../features/boolean/src/session';
import type { AppRuntime } from '../runtime';
import type { BodyMeshView, RebuildController } from '../model/rebuildController';
import {
  getLoadedBooleanFeature,
  loadBooleanFeature,
  type BooleanFeatureModule,
} from './booleanFeatureLoader';
import {
  booleanDraftMatchesFeature,
  booleanPreviewError,
  booleanToolPreviewTone,
  buildPreviewFeatures,
  collectAvailableBodies,
  computePreviewStats,
  EMPTY_PREVIEW_STATS,
  activeContextName,
  formatFallbackHint,
  preselectedFeatureIds,
} from './booleanSessionHelpers';
import { LazyBooleanPanel } from './LazyBooleanPanel';

export type BooleanSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly rebuild: RebuildController;
  readonly features: readonly Feature[];
  readonly meshes: readonly BodyMeshView[];
  readonly lastResult: RebuildResult | null;
  readonly previewResult: RebuildResult | null;
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly isDesktopInput: boolean;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setAppMode: (mode: 'model') => void;
  readonly startKernel: () => void;
  readonly onBeforeOpen: () => void;
  readonly onSelectFeature: (featureId: NodeId | null) => void;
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
  mod: BooleanFeatureModule,
  deps: BooleanSessionDeps,
  next: BooleanDraft,
  editingId: NodeId | null,
  pendingRef: { current: Promise<void> | null },
): void {
  const previewFeat = mod.buildBooleanPreviewFeature(next, editingId);
  if (previewFeat === null) {
    pendingRef.current = null;
    deps.rebuild.clearPreview();
    return;
  }
  const list = buildPreviewFeatures(deps.features, editingId, previewFeat);
  void deps.rebuild.toolPreview(list, 'preview').catch(() => undefined);
  const pending: Promise<void> = deps.rebuild
    .preview(list, 'preview')
    .then(() => {
      if (pendingRef.current === pending) pendingRef.current = null;
    })
    .catch(() => {
      if (pendingRef.current === pending) pendingRef.current = null;
    });
  pendingRef.current = pending;
}

function prepareOpenContext(deps: BooleanSessionDeps): void {
  deps.onBeforeOpen();
  deps.startKernel();
  deps.runtime.toolManager.deactivate({ force: 'discard' });
  if (deps.runtime.store.getDocument().activeSketchId !== null) {
    deps.runtime.store.applyTransient(setActiveSketchCommand(null));
  }
  deps.runtime.store.setCamera(defaultIsoCamera(deps.runtime.store.getCamera()));
  deps.setAppMode('model');
}

function runWithBooleanMod(fn: (mod: BooleanFeatureModule) => void): void {
  const loaded = getLoadedBooleanFeature();
  if (loaded) fn(loaded);
  else void loadBooleanFeature().then(fn, () => undefined);
}

function useBooleanLifecycle(
  deps: BooleanSessionDeps,
  bodies: readonly BooleanBodyOption[],
  editingFeatureId: NodeId | null,
  setEditingFeatureId: (id: NodeId | null) => void,
  activePickSlot: BooleanPickSlot,
  setActivePickSlot: (slot: BooleanPickSlot) => void,
  draftRef: { current: BooleanDraft | null },
  setDraft: (next: BooleanDraft | null) => void,
) {
  const openTokenRef = useRef(0);
  /** The latest in-flight preview rebuild, so OK can wait for it before checking the result. */
  const pendingRef = useRef<Promise<void> | null>(null);

  const commitDraftState = useCallback(
    (mod: BooleanFeatureModule, next: BooleanDraft, editingId: NodeId | null) => {
      draftRef.current = next;
      setDraft(next);
      syncDraftPreview(mod, deps, next, editingId, pendingRef);
    },
    [deps, draftRef, setDraft],
  );

  const openBoolean = useCallback(
    (feature?: BooleanFeature) => {
      if (!feature && bodies.length < 2) {
        deps.showToast('Boolean needs two solid bodies', 'warn');
        return;
      }
      prepareOpenContext(deps);
      const token = (openTokenRef.current += 1);
      runWithBooleanMod((mod) => {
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
    deps.rebuild.clearPreview();
    draftRef.current = null;
    setDraft(null);
    setEditingFeatureId(null);
  }, [deps.rebuild, draftRef, setDraft, setEditingFeatureId]);

  const withDraft = useCallback(
    (updater: (mod: BooleanFeatureModule, current: BooleanDraft) => BooleanDraft) => {
      if (!draftRef.current) return;
      runWithBooleanMod((mod) => {
        const latest = draftRef.current;
        if (!latest) return;
        commitDraftState(mod, updater(mod, latest), editingFeatureId);
      });
    },
    [commitDraftState, draftRef, editingFeatureId],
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
  readonly deps: BooleanSessionDeps;
  readonly draft: BooleanDraft | null;
  readonly bodies: readonly BooleanBodyOption[];
  readonly editingFeature: BooleanFeature | null;
  readonly activePickSlot: BooleanPickSlot;
  readonly previewStats: BooleanPreviewStats;
  readonly canApply: boolean;
  readonly withDraft: (
    updater: (mod: BooleanFeatureModule, current: BooleanDraft) => BooleanDraft,
  ) => void;
  readonly setActivePickSlot: (slot: BooleanPickSlot) => void;
  readonly applyBoolean: () => void;
  readonly cancelBoolean: () => void;
};

function buildBooleanPanelElement(args: BuildBooleanPanelArgs): ReactElement | null {
  const { draft, deps, editingFeature, bodies, previewStats, canApply } = args;
  if (!draft) return null;
  const loaded = getLoadedBooleanFeature();
  const featureLabel =
    editingFeature?.name ?? (loaded ? loaded.nextBooleanFeatureName(deps.doc) : 'Boolean');
  return createElement(LazyBooleanPanel, {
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
    onApply: args.applyBoolean,
    onCancel: args.cancelBoolean,
  });
}

function useBooleanCommit(
  deps: BooleanSessionDeps,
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
      const failed = booleanPreviewError(
        deps.rebuild.getLastPreviewResult(),
        editingFeatureId,
        current.operation,
      );
      if (failed !== null) {
        deps.showToast(failed, 'warn');
        return;
      }
      runWithBooleanMod((mod) => {
        const stored = deps.features.find((f) => f.id === editingFeatureId);
        if (stored?.kind === 'boolean' && booleanDraftMatchesFeature(current, stored)) {
          // OK with no change: close like Esc, no undo step.
          deps.onSelectFeature(stored.id);
          cancelBoolean();
          return;
        }
        const applied = mod.applyBooleanDraft(
          deps.runtime.store,
          current,
          deps.runtime.nextId,
          editingFeatureId,
        );
        if (!applied) {
          deps.showToast('Boolean could not be applied', 'warn');
          return;
        }
        deps.onSelectFeature(applied.featureId);
        cancelBoolean();
        if (previewStats.status === 'warning' && previewStats.message) {
          deps.showToast(previewStats.message, 'warn');
        } else {
          deps.showToast(`${applied.name} applied`);
        }
      });
    };
    const pending = pendingRef.current;
    if (pending) void pending.then(commit);
    else commit();
  }, [canApply, cancelBoolean, deps, draftRef, editingFeatureId, pendingRef, previewStats]);
}

/** Coordinates the lazy Part-mode Boolean card, body picking, live preview, and commit. */
export function useBooleanSession(deps: BooleanSessionDeps): BooleanSession {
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
  const previewStats = useMemo(
    () =>
      draft
        ? computePreviewStats(draft, bodies, deps.previewResult, editingFeatureId)
        : EMPTY_PREVIEW_STATS(bodies.length),
    [bodies, deps.previewResult, draft, editingFeatureId],
  );
  const canApply = Boolean(
    draft &&
    draft.targetBodyId !== null &&
    draft.toolBodyIds.length > 0 &&
    previewStats.status !== 'error',
  );
  const applyBoolean = useBooleanCommit(
    deps,
    draftRef,
    pendingRef,
    canApply,
    editingFeatureId,
    previewStats,
    cancelBoolean,
  );
  const toolPreviewTone = booleanToolPreviewTone(draft, previewStats);
  const statusHint = useMemo(() => {
    if (!draft) return '';
    const loaded = getLoadedBooleanFeature();
    return loaded
      ? loaded.formatBooleanStatusHint(draft, bodies)
      : formatFallbackHint(draft, bodies);
  }, [bodies, draft]);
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
