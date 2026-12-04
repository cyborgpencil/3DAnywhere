import type { Feature, NodeId } from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import { useBooleanSession } from '../boolean/useBooleanSession';
import { useFilletSession, type FilletSession } from '../fillet/useFilletSession';
import { useHoleSession } from '../hole/useHoleSession';
import type { AppRuntime } from '../runtime';
import { useExtrudeSession } from './useExtrudeSession';
import type { useModelSubscriptions } from './useModelSubscriptions';
import type { MoveGizmoSession } from './useMoveGizmoSession';

/** Wires Extrude and Fillet/Chamfer sessions with shared feature-selection state. */
export function useExtrudeAndFilletSessions(deps: {
  readonly runtime: AppRuntime;
  readonly s: ReturnType<typeof useModelSubscriptions>;
  readonly sketchId: NodeId | null;
  readonly hasExtrudeProfile: boolean;
  readonly hasBodyExcept: (id: NodeId | null) => boolean;
  readonly sketchHasProfile: (id: NodeId | null) => boolean;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const { runtime, s, sketchId, hasExtrudeProfile, hasBodyExcept, sketchHasProfile, showToast } =
    deps;
  const startKernel = () => {
    void s.model.kernelHandle.init();
  };
  const extrude = useExtrudeSession({
    runtime,
    rebuild: s.model.rebuild,
    features: s.features,
    componentId: s.doc.activeComponentId,
    sketchId,
    hasExtrudeProfile,
    hasBodyExcept,
    sketchHasProfile,
    meshes: s.meshes,
    selectedSolids: s.selectedSolids,
    kernelReady: s.kernelStatus === 'ready',
    showToast,
    setAppMode: s.setAppMode,
    startKernel,
  });
  const fillet = useFilletSession({
    runtime,
    rebuild: s.model.rebuild,
    features: s.features,
    meshes: s.meshes,
    selectedSolids: s.selectedSolids,
    setSelectedSolids: s.setSelectedSolids,
    selectMode: s.selectMode,
    onSelectMode: s.onSelectMode,
    kernelStatus: s.kernelStatus,
    previewError: s.previewError,
    showToast,
    setAppMode: s.setAppMode,
    startKernel,
    setSelectedFeatureId: extrude.setSelectedFeatureId,
  });
  return { extrude, fillet };
}

/** Wires Boolean and Hole part-mode tool sessions with mutual cancellation. */
export function usePartFeatureSessions(deps: {
  readonly runtime: AppRuntime;
  readonly s: ReturnType<typeof useModelSubscriptions>;
  readonly features: readonly Feature[];
  readonly solids: readonly WorldSolidMesh[];
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly extrude: ReturnType<typeof useExtrudeSession>;
  readonly fillet: FilletSession;
  readonly moveGizmo: MoveGizmoSession;
  readonly holeCancelRef: { current: () => void };
}) {
  const { runtime, s, features, solids, showToast, extrude, fillet, moveGizmo, holeCancelRef } =
    deps;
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
      fillet.cancelDraft();
      moveGizmo.cancelMove();
      holeCancelRef.current();
    },
    onSelectFeature: extrude.setSelectedFeatureId,
  });
  const hole = useHoleSession({
    runtime,
    doc: s.doc,
    camera: s.camera,
    viewport: s.viewport,
    rebuild: s.model.rebuild,
    features,
    componentId: s.doc.activeComponentId,
    solids,
    meshes: s.preview ?? s.meshes,
    selectedSolids: s.selectedSolids,
    lastRebuild: s.lastResult,
    kernelStatus: s.kernelStatus,
    showToast,
    setAppMode: s.setAppMode,
    startKernel: () => {
      void s.model.kernelHandle.init();
    },
  });
  holeCancelRef.current = hole.cancelDraft;
  return { booleanSession, hole };
}
