import type { ExtrudeHandleBinding } from './ExtrudeHandleChrome';
import { extrudeHandleAxis } from './extrudeHandle';
import { useEffect, useMemo, useRef, useSyncExternalStore, type ReactElement } from 'react';
import {
  reorderFeatureCommand,
  setRollbackCommand,
  suppressFeatureCommand,
  type Feature,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type {
  MoveFieldKey,
  SelectionBarMode,
  SelectionFilterState,
  TimelineFeatureStatus,
  TimelineStripProps,
} from '@3da/ui';
import { detectOpenChainPolylinesMm, detectSketchProfiles } from '@3da/sketch';
import type { ExtrudeDraft } from '../../../features/extrude/src/index';
import { findSketchForExtrude } from '../../../features/extrude/src/index';
import { isNodeShown } from '../../../features/3d-view/src/outliner';
import { useBooleanSession, type BooleanSession } from '../boolean/useBooleanSession';
import {
  getImportedBodies,
  importedBodyToSolid,
  subscribeImportedBodies,
} from '../files/importRegistry';
import type { AppRuntime } from '../runtime';
import { setActiveBuiltResults } from '../sketchProjection';
import { loadModelEngine } from './modelEngineLoader';
import {
  buildModelWorkspaceView,
  type ExtrudePadBindings,
  type MovePadBindings,
} from './modelWorkspaceView';
import type { BodyMeshView } from './rebuildController';
import { rebuildSignature, shouldAutoRebuild, type RebuildTrigger } from './rebuildSignature';
import { useExtrudeSession } from './useExtrudeSession';
import { useModelSubscriptions } from './useModelSubscriptions';
import { useMoveGizmoSession, type MoveGizmoSession } from './useMoveGizmoSession';
export { filtersForMode } from './selectionFilters';

export type ModelWorkspace = {
  readonly solids: readonly WorldSolidMesh[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly setSelectedSolids: (fn: (current: ModelSelectionRef[]) => ModelSelectionRef[]) => void;
  readonly hoveredSolids: readonly ModelSelectionRef[];
  readonly appMode: 'sketch' | '3d-view' | 'model';
  readonly setAppMode: (mode: 'sketch' | '3d-view' | 'model') => void;
  readonly renderChrome: (pad: ExtrudePadBindings) => ReactElement;
  readonly renderMovePanel: (pad: MovePadBindings) => ReactElement;
  readonly renderSelectLayer: () => ReactElement;
  readonly timeline: TimelineStripProps;
  readonly draft: ExtrudeDraft | null;
  readonly openSketch: boolean;
  readonly canApplyExtrude: boolean;
  readonly updateExtrudeDraft: (patch: Partial<ExtrudeDraft>) => void;
  readonly applyExtrude: () => void;
  readonly extrudeOpen: boolean;
  /** Extrude panel open and not yet applied: lights the Extrude rail button; otherwise Select is the tool. */
  readonly extrudeToolActive: boolean;
  readonly cancelExtrude: () => void;
  readonly moveGizmo: MoveGizmoSession;
  readonly booleanSession: BooleanSession;
  readonly bindMoveFieldOpener: (fn: (key: MoveFieldKey) => void) => void;
  /** Part-mode selection bar, or null while sketching or in an Extrude / Move panel. */
  readonly selectionBar: ReactElement | null;
  /** True when the bar shows (Part mode, no Extrude or Move panel open); keys 1/2/3 act then. */
  readonly selectionBarVisible: boolean;
  readonly filters: SelectionFilterState;
  readonly selectMode: SelectionBarMode;
  readonly xray: boolean;
  readonly multi: boolean;
  readonly onSelectMode: (mode: SelectionBarMode) => void;
  readonly onToggleBodyMode: () => void;
  readonly onToggleXray: () => void;
  readonly onToggleMulti: () => void;
  readonly onExtrudeTap: () => void;
  readonly hasExtrudeProfile: boolean;
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly kernelError: string | null;
  readonly onRetryKernel: () => void;
  readonly builtMeshes?: readonly BodyMeshView[] | undefined;
  readonly lastRebuild?: RebuildResult | null | undefined;
};

function toWorldSolids(
  doc: ProjectDocument,
  views: readonly BodyMeshView[],
  preview: boolean,
  imported: ReturnType<typeof getImportedBodies>,
): WorldSolidMesh[] {
  const fromFeatures = views
    .filter((view) => {
      const body = Object.values(doc.nodes).find(
        (node) => node.kind === 'body' && node.sourceFeatureId === view.featureId,
      );
      return body === undefined || isNodeShown(doc, body.id);
    })
    .map((view) => ({
      handleId: view.handleId,
      featureId: view.featureId,
      mesh: view.mesh,
      preview,
    }));
  const fromImports = imported
    .filter((record) => isNodeShown(doc, record.bodyId))
    .map(importedBodyToSolid);
  return [...fromFeatures, ...fromImports];
}

export function sketchHasClosedProfile(runtime: AppRuntime, sketchId: NodeId | null): boolean {
  if (sketchId === null) {
    return false;
  }
  const sketch = runtime.store.getDocument().nodes[sketchId];
  if (sketch?.kind !== 'sketch') {
    return false;
  }
  return detectSketchProfiles(sketch).profiles.length > 0;
}

/** True when Extrude can use the sketch: a closed profile or an open chain (DESIGN.md §8). */
export function sketchCanExtrude(runtime: AppRuntime, sketchId: NodeId | null): boolean {
  if (sketchId === null) return false;
  const sketch = runtime.store.getDocument().nodes[sketchId];
  if (sketch?.kind !== 'sketch') return false;
  return (
    detectSketchProfiles(sketch).profiles.length > 0 ||
    detectOpenChainPolylinesMm(sketch).length > 0
  );
}

/** True when the sketch is open: no closed profile but at least one open chain. */
export function sketchIsOpen(runtime: AppRuntime, sketchId: NodeId | null): boolean {
  return sketchCanExtrude(runtime, sketchId) && !sketchHasClosedProfile(runtime, sketchId);
}

function bindTimeline(runtime: AppRuntime, componentId: NodeId, featureCount: number) {
  return {
    onSuppress: (featureId: NodeId, suppressed: boolean) => {
      runtime.store.dispatch(suppressFeatureCommand(componentId, featureId, suppressed));
    },
    onRollbackAfter: (featureId: NodeId | null) => {
      runtime.store.dispatch(
        setRollbackCommand(
          componentId,
          featureId === null ? { mode: 'end' } : { mode: 'after', featureId },
        ),
      );
    },
    onMove: (featureId: NodeId, direction: -1 | 1) => {
      const features = runtime.store.getDocument().nodes[componentId];
      const list = features?.kind === 'component' ? features.features : [];
      const from = list.findIndex((item) => item.id === featureId);
      const to = from + direction;
      if (from < 0 || to < 0 || to >= featureCount) return;
      runtime.store.dispatch(reorderFeatureCommand(componentId, featureId, to));
    },
  };
}

/** Rebuilds whenever the rebuild signature changes, including down to 0 features (clears solids). */
function useAutoRebuild(
  doc: ProjectDocument,
  rebuild: { readonly rebuild: (lane: 'standard') => Promise<unknown> },
  featureCount: number,
  lastRebuild: RebuildResult | null,
): void {
  const last = useRef<RebuildTrigger>({ signature: '', featureCount: 0 });
  useEffect(() => {
    const next = { signature: rebuildSignature(doc), featureCount };
    const run = shouldAutoRebuild(last.current, next);
    last.current = next;
    if (run) void rebuild.rebuild('standard');
  }, [doc, rebuild, featureCount]);
  useEffect(() => {
    setActiveBuiltResults(lastRebuild);
    return () => {
      setActiveBuiltResults(null);
    };
  }, [lastRebuild]);
}

function componentHasBodyExcept(
  doc: ProjectDocument,
  importedCount: number,
  excludeFeatureId: NodeId | null,
): boolean {
  return (
    importedCount > 0 ||
    Object.values(doc.nodes).some(
      (node) =>
        node.kind === 'body' &&
        node.parentId === doc.activeComponentId &&
        node.sourceFeatureId !== excludeFeatureId,
    )
  );
}

function buildFeatureStatusMap(
  lastResult: ReturnType<typeof useModelSubscriptions>['lastResult'],
): Record<string, TimelineFeatureStatus> {
  const out: Record<string, TimelineFeatureStatus> = {};
  for (const report of lastResult?.featureReports ?? []) {
    out[report.featureId] = { status: report.status, message: report.message };
  }
  return out;
}

/** Opens the matching edit card for a timeline row (Boolean card or Extrude card). */
function editFeature(
  featureId: NodeId,
  features: ReturnType<typeof useModelSubscriptions>['features'],
  extrude: ReturnType<typeof useExtrudeSession>,
  moveGizmo: MoveGizmoSession,
  booleanSession: BooleanSession,
): void {
  const feature = features.find((item) => item.id === featureId);
  if (feature?.kind === 'boolean') {
    moveGizmo.cancelMove();
    extrude.cancelDraft();
    booleanSession.openBoolean(feature);
  } else if (feature && (feature.kind === 'extrude' || feature.kind === 'cut')) {
    moveGizmo.cancelMove();
    booleanSession.cancelBoolean();
    extrude.openExtrude(feature);
  }
}

function packModelWorkspace(deps: {
  readonly runtime: AppRuntime;
  readonly s: ReturnType<typeof useModelSubscriptions>;
  readonly features: ReturnType<typeof useModelSubscriptions>['features'];
  readonly solids: readonly WorldSolidMesh[];
  readonly committedSolids: readonly WorldSolidMesh[];
  readonly hasExtrudeProfile: boolean;
  readonly draftSketchOpen: boolean;
  readonly hasBodyExcept: (id: NodeId | null) => boolean;
  readonly extrude: ReturnType<typeof useExtrudeSession>;
  readonly moveGizmo: MoveGizmoSession;
  readonly booleanSession: BooleanSession;
  readonly moveFieldOpenerRef: { current: ((key: MoveFieldKey) => void) | null };
}): ModelWorkspace {
  const { runtime, s, features, solids, committedSolids, extrude, moveGizmo, booleanSession } =
    deps;
  const timeline = bindTimeline(runtime, s.doc.activeComponentId, features.length);
  return buildModelWorkspaceView({
    kernelStatus: s.kernelStatus,
    kernelError: s.kernelError,
    onRetryKernel: () => void s.model.kernelHandle.init(),
    draft: extrude.draft,
    openSketch: extrude.draft
      ? sketchIsOpen(runtime, extrude.draft.sketchId)
      : deps.draftSketchOpen,
    hasExistingBody: deps.hasBodyExcept(extrude.editingFeatureId),
    displayUnit: s.doc.units.displayUnit,
    displayPrecision: s.doc.units.precision,
    editingName: features.find((feature) => feature.id === extrude.editingFeatureId)?.name,
    applied: extrude.applied,
    extrudeHandle: bindExtrudeHandle(s.doc, extrude),
    canApply:
      deps.hasExtrudeProfile && (extrude.draft?.distanceMm ?? 0) > 0 && s.kernelStatus === 'ready',
    updateDraft: extrude.updateDraft,
    applyDraft: extrude.applyDraft,
    cancelDraft: extrude.cancelDraft,
    features,
    featureStatuses: buildFeatureStatusMap(s.lastResult),
    rollback: s.component?.rollback ?? { mode: 'end' },
    selectedFeatureId: extrude.selectedFeatureId,
    onSelectFeature: extrude.setSelectedFeatureId,
    onEditFeature: (featureId) => {
      editFeature(featureId, features, extrude, moveGizmo, booleanSession);
    },
    ...timeline,
    selectEnabled: s.doc.activeSketchId === null && s.kernelStatus === 'ready',
    multi: s.multi,
    camera: s.camera,
    viewport: s.viewport,
    solids,
    committedSolids,
    selectedSolids: s.selectedSolids,
    hoveredSolids: s.hoveredSolids,
    setHoveredSolids: s.setHoveredSolids,
    filters: s.filters,
    selectMode: s.selectMode,
    xray: s.xray,
    setSelectedSolids: s.setSelectedSolids,
    builtMeshes: s.preview ?? s.meshes,
    lastRebuild: s.lastResult,
    appMode: s.appMode,
    setAppMode: s.setAppMode,
    onSelectMode: s.onSelectMode,
    onToggleBodyMode: s.onToggleBodyMode,
    onToggleXray: s.onToggleXray,
    onToggleMulti: s.onToggleMulti,
    onExtrudeTap: () => {
      moveGizmo.cancelMove();
      booleanSession.cancelBoolean();
      extrude.openExtrude();
    },
    hasExtrudeProfile: deps.hasExtrudeProfile,
    filterVisible: s.doc.activeSketchId === null,
    moveGizmo,
    booleanSession,
    bindMoveFieldOpener: (fn) => {
      deps.moveFieldOpenerRef.current = fn;
    },
  });
}

/** Loads the kernel client chunk outside sketches; starts the kernel worker on the first Part-mode entry. */
function useModelEngineStart(
  activeSketchId: NodeId | null,
  appMode: 'sketch' | '3d-view' | 'model',
  kernelHandle: { readonly init: () => Promise<void> },
): void {
  useEffect(() => {
    if (activeSketchId === null) {
      void loadModelEngine().catch(() => undefined);
    }
  }, [activeSketchId]);
  // The kernel worker starts on the first Part-mode entry (or first kernel use), not at launch.
  useEffect(() => {
    if (appMode === 'model') {
      void kernelHandle.init();
    }
  }, [appMode, kernelHandle]);
}

function bindExtrudeHandle(
  doc: ProjectDocument,
  extrude: ReturnType<typeof useExtrudeSession>,
): ExtrudeHandleBinding | null {
  const draft = extrude.draft;
  if (draft === null) return null;
  const axis = extrudeHandleAxis(doc, draft);
  if (axis === null) return null;
  return {
    axis,
    distanceMm: draft.distanceMm,
    direction: draft.direction,
    displayUnit: doc.units.displayUnit,
    onDepth: (distanceMm) => {
      extrude.updateDraft({ distanceMm });
    },
  };
}

function useModelToolSessions(
  runtime: AppRuntime,
  s: ReturnType<typeof useModelSubscriptions>,
  features: readonly Feature[],
  sketchId: NodeId | null,
  hasExtrudeProfile: boolean,
  hasBodyExcept: (excludeFeatureId: NodeId | null) => boolean,
  solids: readonly WorldSolidMesh[],
  showToast: (text: string, tone?: 'success' | 'warn') => void,
) {
  const extrude = useExtrudeSession({
    runtime,
    rebuild: s.model.rebuild,
    features,
    componentId: s.doc.activeComponentId,
    sketchId,
    hasExtrudeProfile,
    hasBodyExcept,
    sketchHasProfile: (id) => sketchCanExtrude(runtime, id),
    meshes: s.meshes,
    selectedSolids: s.selectedSolids,
    kernelReady: s.kernelStatus === 'ready',
    showToast,
    setAppMode: s.setAppMode,
    startKernel: () => {
      void s.model.kernelHandle.init();
    },
  });
  const snapSettings = useSyncExternalStore(
    runtime.snapSettings.subscribe,
    runtime.snapSettings.getSettings,
  );
  const moveFieldOpenerRef = useRef<((key: MoveFieldKey) => void) | null>(null);
  const booleanSessionRef = useRef<(() => void) | null>(null);
  const moveGizmo = useMoveGizmoSession({
    runtime,
    doc: s.doc,
    camera: s.camera,
    viewport: s.viewport,
    solids,
    selectedSolids: s.selectedSolids,
    setSelectedSolids: s.setSelectedSolids,
    gridSizeMm: snapSettings.gridSizeMm,
    showToast,
    onBeforeOpen: () => {
      extrude.cancelDraft();
      booleanSessionRef.current?.();
    },
    onOpenNumericField: (key) => {
      moveFieldOpenerRef.current?.(key);
    },
  });
  const booleanSession = useBooleanSession({
    runtime,
    doc: s.doc,
    rebuild: s.model.rebuild,
    features,
    meshes: s.meshes,
    lastResult: s.lastResult,
    previewResult: s.previewResult,
    selectedSolids: s.selectedSolids,
    isDesktopInput: s.lastInputDevice === 'mouse',
    showToast,
    setAppMode: s.setAppMode,
    startKernel: () => {
      void s.model.kernelHandle.init();
    },
    onBeforeOpen: () => {
      extrude.cancelDraft();
      moveGizmo.cancelMove();
    },
    onSelectFeature: extrude.setSelectedFeatureId,
  });
  booleanSessionRef.current = booleanSession.cancelBoolean;
  return { extrude, moveGizmo, booleanSession, moveFieldOpenerRef };
}

/** Subscribes to kernel rebuilds and drives Extrude, Move, timeline, and model selection chrome. */
export function useModelWorkspace(
  runtime: AppRuntime,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
): ModelWorkspace {
  const s = useModelSubscriptions(runtime);
  const features = useMemo(() => s.features, [s.features]);
  const sketchId = findSketchForExtrude(s.doc, s.doc.activeSketchId);
  const hasExtrudeProfile = sketchCanExtrude(runtime, sketchId);
  const draftSketchOpen = sketchIsOpen(runtime, sketchId);
  // Move rows alone never start the kernel: only extrude and cut features build solids.
  const geometryCount = features.filter((feature) => feature.kind !== 'move').length;
  useAutoRebuild(s.doc, s.model.rebuild, geometryCount, s.lastResult);
  useModelEngineStart(s.doc.activeSketchId, s.appMode, s.model.kernelHandle);

  const imported = useSyncExternalStore(subscribeImportedBodies, getImportedBodies);
  const committedSolids = useMemo(
    () => toWorldSolids(s.doc, s.meshes, false, imported),
    [s.doc, s.meshes, imported],
  );
  const solids = useMemo(
    () => (s.preview ? toWorldSolids(s.doc, s.preview, true, imported) : committedSolids),
    [s.doc, s.preview, imported, committedSolids],
  );
  const hasBodyExcept = (excludeFeatureId: NodeId | null): boolean =>
    componentHasBodyExcept(s.doc, imported.length, excludeFeatureId);
  const { extrude, moveGizmo, booleanSession, moveFieldOpenerRef } = useModelToolSessions(
    runtime,
    s,
    features,
    sketchId,
    hasExtrudeProfile,
    hasBodyExcept,
    solids,
    showToast,
  );
  return packModelWorkspace({
    runtime,
    s,
    features,
    solids,
    committedSolids,
    hasExtrudeProfile,
    draftSketchOpen,
    hasBodyExcept,
    extrude,
    moveGizmo,
    booleanSession,
    moveFieldOpenerRef,
  });
}
