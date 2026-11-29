import { useEffect, useMemo, useRef, useSyncExternalStore, type ReactElement } from 'react';
import {
  reorderFeatureCommand,
  setRollbackCommand,
  suppressFeatureCommand,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { SelectionFilterState } from '@3da/ui';
import { detectSketchProfiles } from '@3da/sketch';
import { findSketchForExtrude } from '../../../features/extrude/src/index';
import { isNodeShown } from '../../../features/3d-view/src/outliner';
import {
  getImportedBodies,
  importedBodyToSolid,
  subscribeImportedBodies,
} from '../files/importRegistry';
import type { AppRuntime } from '../runtime';
import { buildModelWorkspaceView } from './modelWorkspaceView';
import type { BodyMeshView } from './rebuildController';
import { rebuildSignature } from './rebuildSignature';
import { useExtrudeSession } from './useExtrudeSession';
import { useModelSubscriptions } from './useModelSubscriptions';
export { toggleFilter } from './selectionFilters';

export type ModelWorkspace = {
  readonly solids: readonly WorldSolidMesh[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly appMode: 'sketch' | '3d-view' | 'model';
  readonly setAppMode: (mode: 'sketch' | '3d-view' | 'model') => void;
  readonly chrome: ReactElement;
  readonly filterRail: ReactElement | null;
  readonly filters: SelectionFilterState;
  readonly multi: boolean;
  readonly onToggleFilter: (key: keyof SelectionFilterState) => void;
  readonly onToggleMulti: () => void;
  readonly onExtrudeTap: () => void;
  readonly hasExtrudeProfile: boolean;
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly kernelError: string | null;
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

/** Subscribes to kernel rebuilds and drives Extrude, timeline, and model selection chrome. */
export function useModelWorkspace(
  runtime: AppRuntime,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
): ModelWorkspace {
  const s = useModelSubscriptions(runtime);
  const lastSig = useRef('');
  const features = useMemo(() => s.features, [s.features]);
  const sketchId = findSketchForExtrude(s.doc, s.doc.activeSketchId);
  const hasExtrudeProfile = sketchHasClosedProfile(runtime, sketchId);

  useEffect(() => {
    const sig = rebuildSignature(s.doc);
    if (sig === lastSig.current || features.length === 0) {
      lastSig.current = sig;
      return;
    }
    lastSig.current = sig;
    void s.model.rebuild.rebuild('standard');
  }, [s.doc, s.model.rebuild, features.length]);

  const imported = useSyncExternalStore(subscribeImportedBodies, getImportedBodies);
  const solids = useMemo(
    () => toWorldSolids(s.doc, s.preview ?? s.meshes, s.preview !== null, imported),
    [s.doc, s.meshes, s.preview, imported],
  );
  const extrude = useExtrudeSession({
    runtime,
    rebuild: s.model.rebuild,
    features,
    componentId: s.doc.activeComponentId,
    sketchId,
    hasExtrudeProfile,
    sketchHasProfile: (id) => sketchHasClosedProfile(runtime, id),
    meshes: s.meshes,
    selectedSolids: s.selectedSolids,
    kernelReady: s.kernelStatus === 'ready',
    showToast,
    setAppMode: s.setAppMode,
    startKernel: () => {
      void s.model.kernelHandle.init();
    },
  });
  const timeline = bindTimeline(runtime, s.doc.activeComponentId, features.length);
  return buildModelWorkspaceView({
    kernelStatus: s.kernelStatus,
    kernelError: s.kernelError,
    draft: extrude.draft,
    editingName: features.find((feature) => feature.id === extrude.editingFeatureId)?.name,
    canApply:
      hasExtrudeProfile && (extrude.draft?.distanceMm ?? 0) > 0 && s.kernelStatus === 'ready',
    updateDraft: extrude.updateDraft,
    applyDraft: extrude.applyDraft,
    cancelDraft: extrude.cancelDraft,
    features,
    rollback: s.component?.rollback ?? { mode: 'end' },
    selectedFeatureId: extrude.selectedFeatureId,
    onSelectFeature: extrude.setSelectedFeatureId,
    onEditFeature: (featureId) => {
      const feature = features.find((item) => item.id === featureId);
      if (feature) extrude.openExtrude(feature);
    },
    ...timeline,
    selectEnabled: s.doc.activeSketchId === null && s.kernelStatus === 'ready',
    multi: s.multi,
    camera: s.camera,
    viewport: s.viewport,
    solids,
    selectedSolids: s.selectedSolids,
    filters: s.filters,
    setSelectedSolids: s.setSelectedSolids,
    appMode: s.appMode,
    setAppMode: s.setAppMode,
    onToggleFilter: s.onToggleFilter,
    onToggleMulti: s.onToggleMulti,
    onExtrudeTap: () => {
      extrude.openExtrude();
    },
    hasExtrudeProfile,
    filterVisible: s.doc.activeSketchId === null,
  });
}
