import { useEffect, useMemo, useRef, useSyncExternalStore, type ReactElement } from 'react';
import {
  reorderFeatureCommand,
  setRollbackCommand,
  suppressFeatureCommand,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type {
  MoveFieldKey,
  SelectionBarMode,
  SelectionFilterState,
  TimelineStripProps,
} from '@3da/ui';
import { detectOpenChainPolylinesMm, detectSketchProfiles } from '@3da/sketch';
import type { ExtrudeDraft } from '../../../features/extrude/src/index';
import { findSketchForExtrude } from '../../../features/extrude/src/index';
import { isNodeShown } from '../../../features/3d-view/src/outliner';
import type { BooleanSession } from '../boolean/useBooleanSession';
import {
  getImportedBodies,
  importedBodyToSolid,
  subscribeImportedBodies,
} from '../files/importRegistry';
import { loadFilletFeature } from '../fillet/filletLoader';
import { buildFilletPackFields } from '../fillet/filletWorkspaceHelpers';
import { type FilletSession } from '../fillet/useFilletSession';
import type { AppRuntime } from '../runtime';
import type { HoleSession } from '../hole/useHoleSession';
import { setActiveBuiltResults } from '../sketchProjection';
import { loadModelEngine } from './modelEngineLoader';
import {
  buildModelWorkspaceView,
  type ExtrudePadBindings,
  type FilletPadBindings,
  type HolePadBindings,
  type MovePadBindings,
} from './modelWorkspaceView';
import type { BodyMeshView } from './rebuildController';
import { rebuildSignature, shouldAutoRebuild, type RebuildTrigger } from './rebuildSignature';
import { useModelSubscriptions } from './useModelSubscriptions';
import { useMoveGizmoSession, type MoveGizmoSession } from './useMoveGizmoSession';
import { useExtrudeAndFilletSessions, usePartFeatureSessions } from './usePartFeatureSessions';
import {
  bindExtrudeHandle,
  buildFeatureStatusMap,
  packWorkspaceActions,
  type PackWorkspaceDeps,
} from './workspacePackHelpers';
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
  readonly renderHolePanel: (pad: HolePadBindings) => ReactElement;
  readonly renderFilletPanel: (pad: FilletPadBindings) => ReactElement;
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
  readonly fillet: FilletSession;
  readonly canFillet: boolean;
  readonly onFilletTap: () => void;
  readonly onChamferTap: () => void;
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
  readonly canHole: boolean;
  readonly onHoleTap: () => void;
  readonly holeOpen: boolean;
  readonly hole: HoleSession;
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

function packExtrudeBindings(deps: PackWorkspaceDeps) {
  const { runtime, s, features, extrude } = deps;
  return {
    draft: extrude.draft,
    openSketch: extrude.draft
      ? sketchIsOpen(runtime, extrude.draft.sketchId)
      : deps.draftSketchOpen,
    hasExistingBody: deps.hasBodyExcept(extrude.editingFeatureId),
    editingName: features.find((feature) => feature.id === extrude.editingFeatureId)?.name,
    applied: extrude.applied,
    extrudeHandle: bindExtrudeHandle(s.doc, extrude),
    canApply:
      deps.hasExtrudeProfile && (extrude.draft?.distanceMm ?? 0) > 0 && s.kernelStatus === 'ready',
    updateDraft: extrude.updateDraft,
    applyDraft: extrude.applyDraft,
    cancelDraft: extrude.cancelDraft,
    selectedFeatureId: extrude.selectedFeatureId,
    onSelectFeature: extrude.setSelectedFeatureId,
    hasExtrudeProfile: deps.hasExtrudeProfile,
  };
}

function packModelSelectionProps(
  s: ReturnType<typeof useModelSubscriptions>,
  solids: readonly WorldSolidMesh[],
  committedSolids: readonly WorldSolidMesh[],
) {
  return {
    selectEnabled: s.doc.activeSketchId === null && s.kernelStatus === 'ready',
    multi: s.multi,
    camera: s.camera,
    viewport: s.viewport,
    solids,
    committedSolids,
    baseMeshes: s.meshes,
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
  };
}

function packModelWorkspace(deps: PackWorkspaceDeps): ModelWorkspace {
  const {
    runtime,
    s,
    features,
    solids,
    committedSolids,
    extrude,
    hole,
    fillet,
    moveGizmo,
    booleanSession,
  } = deps;
  return buildModelWorkspaceView({
    kernelStatus: s.kernelStatus,
    kernelError: s.kernelError,
    onRetryKernel: () => {
      void s.model.kernelHandle.init();
    },
    displayUnit: s.doc.units.displayUnit,
    displayPrecision: s.doc.units.precision,
    features,
    featureStatuses: buildFeatureStatusMap(s.lastResult),
    rollback: s.component?.rollback ?? { mode: 'end' },
    ...packModelSelectionProps(s, solids, committedSolids),
    canHole: deps.canHole,
    hole,
    filterVisible: s.doc.activeSketchId === null,
    moveGizmo,
    booleanSession,
    ...packExtrudeBindings(deps),
    ...bindTimeline(runtime, s.doc.activeComponentId, features.length),
    ...packWorkspaceActions(deps),
    ...buildFilletPackFields(
      s,
      features,
      extrude,
      fillet,
      moveGizmo,
      booleanSession,
      hole.cancelDraft,
    ),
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

function useModelToolSessions(deps: {
  readonly runtime: AppRuntime;
  readonly s: ReturnType<typeof useModelSubscriptions>;
  readonly features: ReturnType<typeof useModelSubscriptions>['features'];
  readonly solids: readonly WorldSolidMesh[];
  readonly sketchId: NodeId | null;
  readonly hasExtrudeProfile: boolean;
  readonly hasBodyExcept: (id: NodeId | null) => boolean;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const { runtime, s, features, solids, sketchId, hasExtrudeProfile, hasBodyExcept, showToast } =
    deps;
  const { extrude, fillet } = useExtrudeAndFilletSessions({
    runtime,
    s,
    sketchId,
    hasExtrudeProfile,
    hasBodyExcept,
    sketchHasProfile: (id) => sketchCanExtrude(runtime, id),
    showToast,
  });
  const snapSettings = useSyncExternalStore(
    runtime.snapSettings.subscribe,
    runtime.snapSettings.getSettings,
  );
  const holeCancelRef = useRef<() => void>(() => undefined);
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
      holeCancelRef.current();
      fillet.cancelDraft();
    },
    onOpenNumericField: (key) => {
      moveFieldOpenerRef.current?.(key);
    },
  });
  const { booleanSession, hole } = usePartFeatureSessions({
    runtime,
    s,
    features,
    solids,
    showToast,
    extrude,
    fillet,
    moveGizmo,
    holeCancelRef,
  });
  booleanSessionRef.current = booleanSession.cancelBoolean;
  return { extrude, fillet, hole, moveGizmo, booleanSession, moveFieldOpenerRef };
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
  // Move rows alone never start the kernel: only geometry, boolean, and hole features build solids.
  const geometryCount = features.filter((feature) => feature.kind !== 'move').length;
  useAutoRebuild(s.doc, s.model.rebuild, geometryCount, s.lastResult);
  useModelEngineStart(s.doc.activeSketchId, s.appMode, s.model.kernelHandle);
  useEffect(() => {
    if (s.doc.activeSketchId === null) {
      void loadFilletFeature().catch(() => undefined);
    }
  }, [s.doc.activeSketchId]);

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
  const sessions = useModelToolSessions({
    runtime,
    s,
    features,
    solids,
    sketchId,
    hasExtrudeProfile,
    hasBodyExcept,
    showToast,
  });
  const canHole =
    solids.some((solid) => solid.featureId !== null) ||
    features.some((f) => !f.suppressed && (f.kind === 'extrude' || f.kind === 'cut'));
  return packModelWorkspace({
    runtime,
    s,
    features,
    solids,
    committedSolids,
    hasExtrudeProfile,
    draftSketchOpen,
    hasBodyExcept,
    canHole,
    ...sessions,
  });
}
