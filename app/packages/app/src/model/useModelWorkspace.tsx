import { useEffect, useMemo, useRef, useSyncExternalStore, type ReactElement } from 'react';
import {
  reorderFeatureCommand,
  setRollbackCommand,
  suppressFeatureCommand,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { MoveFieldKey, SelectionFilterState, TimelineStripProps } from '@3da/ui';
import { detectOpenChainPolylinesMm, detectSketchProfiles } from '@3da/sketch';
import type { ExtrudeDraft } from '../../../features/extrude/src/index';
import { findSketchForExtrude } from '../../../features/extrude/src/index';
import { isNodeShown } from '../../../features/3d-view/src/outliner';
import {
  getImportedBodies,
  importedBodyToSolid,
  subscribeImportedBodies,
} from '../files/importRegistry';
import type { AppRuntime } from '../runtime';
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
export { toggleFilter } from './selectionFilters';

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
  readonly cancelExtrude: () => void;
  readonly moveGizmo: MoveGizmoSession;
  readonly bindMoveFieldOpener: (fn: (key: MoveFieldKey) => void) => void;
  readonly filterRail: ReactElement | null;
  readonly filters: SelectionFilterState;
  readonly multi: boolean;
  readonly onToggleFilter: (key: keyof SelectionFilterState) => void;
  readonly onToggleMulti: () => void;
  readonly onExtrudeTap: () => void;
  readonly hasExtrudeProfile: boolean;
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly kernelError: string | null;
  readonly onRetryKernel: () => void;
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
): void {
  const last = useRef<RebuildTrigger>({ signature: '', featureCount: 0 });
  useEffect(() => {
    const next = { signature: rebuildSignature(doc), featureCount };
    const run = shouldAutoRebuild(last.current, next);
    last.current = next;
    if (run) void rebuild.rebuild('standard');
  }, [doc, rebuild, featureCount]);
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

function packModelWorkspace(deps: {
  readonly runtime: AppRuntime;
  readonly s: ReturnType<typeof useModelSubscriptions>;
  readonly features: ReturnType<typeof useModelSubscriptions>['features'];
  readonly solids: readonly WorldSolidMesh[];
  readonly hasExtrudeProfile: boolean;
  readonly draftSketchOpen: boolean;
  readonly hasBodyExcept: (id: NodeId | null) => boolean;
  readonly extrude: ReturnType<typeof useExtrudeSession>;
  readonly moveGizmo: MoveGizmoSession;
  readonly moveFieldOpenerRef: { current: ((key: MoveFieldKey) => void) | null };
}): ModelWorkspace {
  const { runtime, s, features, solids, extrude, moveGizmo } = deps;
  const timeline = bindTimeline(runtime, s.doc.activeComponentId, features.length);
  return buildModelWorkspaceView({
    kernelStatus: s.kernelStatus,
    kernelError: s.kernelError,
    onRetryKernel: () => {
      void s.model.kernelHandle.init();
    },
    draft: extrude.draft,
    openSketch: extrude.draft
      ? sketchIsOpen(runtime, extrude.draft.sketchId)
      : deps.draftSketchOpen,
    hasExistingBody: deps.hasBodyExcept(extrude.editingFeatureId),
    displayUnit: s.doc.units.displayUnit,
    displayPrecision: s.doc.units.precision,
    editingName: features.find((feature) => feature.id === extrude.editingFeatureId)?.name,
    canApply:
      deps.hasExtrudeProfile && (extrude.draft?.distanceMm ?? 0) > 0 && s.kernelStatus === 'ready',
    updateDraft: extrude.updateDraft,
    applyDraft: extrude.applyDraft,
    cancelDraft: extrude.cancelDraft,
    features,
    rollback: s.component?.rollback ?? { mode: 'end' },
    selectedFeatureId: extrude.selectedFeatureId,
    onSelectFeature: extrude.setSelectedFeatureId,
    onEditFeature: (featureId) => {
      const feature = features.find((item) => item.id === featureId);
      if (feature && feature.kind !== 'move') {
        moveGizmo.cancelMove();
        extrude.openExtrude(feature);
      }
    },
    ...timeline,
    selectEnabled: s.doc.activeSketchId === null && s.kernelStatus === 'ready',
    multi: s.multi,
    camera: s.camera,
    viewport: s.viewport,
    solids,
    selectedSolids: s.selectedSolids,
    hoveredSolids: s.hoveredSolids,
    setHoveredSolids: s.setHoveredSolids,
    filters: s.filters,
    setSelectedSolids: s.setSelectedSolids,
    appMode: s.appMode,
    setAppMode: s.setAppMode,
    onToggleFilter: s.onToggleFilter,
    onToggleMulti: s.onToggleMulti,
    onExtrudeTap: () => {
      moveGizmo.cancelMove();
      extrude.openExtrude();
    },
    hasExtrudeProfile: deps.hasExtrudeProfile,
    filterVisible: s.doc.activeSketchId === null,
    moveGizmo,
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
  useAutoRebuild(s.doc, s.model.rebuild, geometryCount);
  useModelEngineStart(s.doc.activeSketchId, s.appMode, s.model.kernelHandle);

  const imported = useSyncExternalStore(subscribeImportedBodies, getImportedBodies);
  const solids = useMemo(
    () => toWorldSolids(s.doc, s.preview ?? s.meshes, s.preview !== null, imported),
    [s.doc, s.meshes, s.preview, imported],
  );
  const hasBodyExcept = (excludeFeatureId: NodeId | null): boolean =>
    componentHasBodyExcept(s.doc, imported.length, excludeFeatureId);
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
    },
    onOpenNumericField: (key) => {
      moveFieldOpenerRef.current?.(key);
    },
  });
  return packModelWorkspace({
    runtime,
    s,
    features,
    solids,
    hasExtrudeProfile,
    draftSketchOpen,
    hasBodyExcept,
    extrude,
    moveGizmo,
    moveFieldOpenerRef,
  });
}
