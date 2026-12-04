import { createElement, useCallback, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  findBodyForFeature,
  setActiveSketchCommand,
  type BooleanFeature,
  type BooleanOperation,
  type Feature,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef } from '@3da/render';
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
  readonly renderPanel: () => ReactElement | null;
};

function bodyDisplayName(
  doc: ProjectDocument,
  features: readonly Feature[],
  featureId: NodeId,
): string {
  const body = findBodyForFeature(doc, featureId);
  if (body) return body.name;
  return features.find((f) => f.id === featureId)?.name ?? featureId;
}

function collectAvailableBodies(
  doc: ProjectDocument,
  features: readonly Feature[],
  meshes: readonly BodyMeshView[],
  lastResult: RebuildResult | null,
  editingFeature: BooleanFeature | null,
): BooleanBodyOption[] {
  const shapes = lastResult?.shapes ?? [];
  const list: BooleanBodyOption[] = [];
  const seen = new Set<NodeId>();
  const add = (featureId: NodeId, volumeMm3: number) => {
    if (seen.has(featureId)) return;
    seen.add(featureId);
    list.push({ featureId, name: bodyDisplayName(doc, features, featureId), volumeMm3 });
  };
  for (const shape of shapes) {
    if (shape.featureId && shape.volumeMm3 > 0) add(shape.featureId, shape.volumeMm3);
  }
  if (list.length === 0) {
    for (const view of meshes) {
      if (view.featureId) add(view.featureId, 1);
    }
  }
  if (editingFeature) {
    for (const id of [editingFeature.targetBodyId, ...editingFeature.toolBodyIds]) {
      if (!seen.has(id)) add(id, 0);
    }
  }
  return list;
}

function preselectedFeatureIds(
  selected: readonly ModelSelectionRef[],
  meshes: readonly BodyMeshView[],
): NodeId[] {
  const ids: NodeId[] = [];
  for (const item of selected) {
    const view = meshes.find((m) => m.handleId === item.handleId);
    if (view?.featureId && !ids.includes(view.featureId)) {
      ids.push(view.featureId);
    }
  }
  return ids;
}

function buildPreviewFeatures(
  features: readonly Feature[],
  editingFeatureId: NodeId | null,
  previewFeature: BooleanFeature,
): Feature[] {
  if (!editingFeatureId) return [...features, previewFeature];
  return features.map((f) =>
    f.id === editingFeatureId ? { ...f, ...previewFeature, id: f.id, name: f.name } : f,
  );
}

function computePreviewStats(
  draft: BooleanDraft,
  bodies: readonly BooleanBodyOption[],
  previewResult: RebuildResult | null,
  editingFeatureId: NodeId | null,
): BooleanPreviewStats {
  const beforeCount = bodies.length;
  const targetVol = bodies.find((b) => b.featureId === draft.targetBodyId)?.volumeMm3 ?? null;
  if (draft.targetBodyId === null || draft.toolBodyIds.length === 0) {
    return {
      status: 'incomplete',
      bodyCountBefore: beforeCount,
      bodyCountAfter: beforeCount,
      volumeBeforeMm3: targetVol,
      volumeAfterMm3: null,
      message:
        draft.targetBodyId === null ? 'Pick a target body.' : 'Pick one or more tool bodies.',
    };
  }
  const expectedAfter = draft.keepTools
    ? beforeCount
    : Math.max(1, beforeCount - draft.toolBodyIds.length);
  const previewId = editingFeatureId ?? 'preview-boolean';
  const report = previewResult?.featureReports.find((r) => r.featureId === previewId);
  if (previewResult?.status === 'rolled-back' || report?.status === 'failed') {
    return {
      status: 'error',
      bodyCountBefore: beforeCount,
      bodyCountAfter: beforeCount,
      volumeBeforeMm3: targetVol,
      volumeAfterMm3: null,
      message: report?.message ?? previewResult?.error?.message ?? 'Boolean operation failed.',
    };
  }
  if (previewResult?.status === 'ok' && report) {
    const resultShape = previewResult.shapes.find((s) => s.featureId === draft.targetBodyId);
    return {
      status: report.status === 'warning' ? 'warning' : 'ok',
      bodyCountBefore: beforeCount,
      bodyCountAfter: previewResult.shapes.length,
      volumeBeforeMm3: targetVol,
      volumeAfterMm3: resultShape?.volumeMm3 ?? report.volumeMm3,
      message: report.message ?? null,
    };
  }
  return {
    status: 'ok',
    bodyCountBefore: beforeCount,
    bodyCountAfter: expectedAfter,
    volumeBeforeMm3: targetVol,
    volumeAfterMm3: null,
    message: null,
  };
}

function formatFallbackHint(draft: BooleanDraft, bodies: readonly BooleanBodyOption[]): string {
  const op =
    draft.operation === 'union'
      ? 'Union'
      : draft.operation === 'subtract'
        ? 'Subtract'
        : 'Intersect';
  const nameOf = (id: NodeId): string => bodies.find((b) => b.featureId === id)?.name ?? id;
  if (!draft.targetBodyId) return `${op} · pick target`;
  if (draft.toolBodyIds.length === 0) return `${op} · ${nameOf(draft.targetBodyId)} · pick tool`;
  const sym = draft.operation === 'union' ? '+' : draft.operation === 'subtract' ? '−' : '∩';
  return `${op} · ${nameOf(draft.targetBodyId)} ${sym} ${String(draft.toolBodyIds.length)} tool`;
}

function activeContextName(doc: ProjectDocument): string {
  const comp = doc.nodes[doc.activeComponentId];
  const raw = comp?.kind === 'component' ? comp.name : 'Part 1';
  const match = /^Component (\d+)$/.exec(raw);
  return match?.[1] ? `Part ${match[1]}` : raw;
}

function syncDraftPreview(
  mod: BooleanFeatureModule,
  deps: BooleanSessionDeps,
  next: BooleanDraft,
  editingId: NodeId | null,
): void {
  const previewFeat = mod.buildBooleanPreviewFeature(next, editingId);
  if (previewFeat === null) {
    deps.rebuild.clearPreview();
    return;
  }
  void deps.rebuild
    .preview(buildPreviewFeatures(deps.features, editingId, previewFeat), 'preview')
    .catch(() => undefined);
}

function prepareOpenContext(deps: BooleanSessionDeps): void {
  deps.onBeforeOpen();
  deps.startKernel();
  deps.runtime.toolManager.deactivate({ force: 'discard' });
  if (deps.runtime.store.getDocument().activeSketchId !== null) {
    deps.runtime.store.dispatch(setActiveSketchCommand(null));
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

  const commitDraftState = useCallback(
    (mod: BooleanFeatureModule, next: BooleanDraft, editingId: NodeId | null) => {
      draftRef.current = next;
      setDraft(next);
      syncDraftPreview(mod, deps, next, editingId);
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

  return { openBoolean, cancelBoolean, withDraft, pickBody };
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

const EMPTY_PREVIEW_STATS = (bodyCount: number): BooleanPreviewStats => ({
  status: 'incomplete',
  bodyCountBefore: bodyCount,
  bodyCountAfter: bodyCount,
  volumeBeforeMm3: null,
  volumeAfterMm3: null,
  message: null,
});

function useBooleanCommit(
  deps: BooleanSessionDeps,
  draftRef: { readonly current: BooleanDraft | null },
  canApply: boolean,
  editingFeatureId: NodeId | null,
  previewStats: BooleanPreviewStats,
  cancelBoolean: () => void,
): () => void {
  return useCallback(() => {
    const current = draftRef.current;
    if (!current || !canApply) return;
    runWithBooleanMod((mod) => {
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
  }, [canApply, cancelBoolean, deps, draftRef, editingFeatureId, previewStats]);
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
  const { openBoolean, cancelBoolean, withDraft, pickBody } = useBooleanLifecycle(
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
    canApply,
    editingFeatureId,
    previewStats,
    cancelBoolean,
  );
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
    renderPanel: () => buildBooleanPanelElement(panelArgs),
  };
}
