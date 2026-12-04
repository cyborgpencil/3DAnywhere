import type { Feature } from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import { useBooleanSession } from '../boolean/useBooleanSession';
import { useHoleSession } from '../hole/useHoleSession';
import type { AppRuntime } from '../runtime';
import type { useExtrudeSession } from './useExtrudeSession';
import type { useModelSubscriptions } from './useModelSubscriptions';
import type { MoveGizmoSession } from './useMoveGizmoSession';

/** Wires Boolean and Hole part-mode tool sessions with mutual cancellation. */
export function usePartFeatureSessions(deps: {
  readonly runtime: AppRuntime;
  readonly s: ReturnType<typeof useModelSubscriptions>;
  readonly features: readonly Feature[];
  readonly solids: readonly WorldSolidMesh[];
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly extrude: ReturnType<typeof useExtrudeSession>;
  readonly moveGizmo: MoveGizmoSession;
  readonly holeCancelRef: { current: () => void };
}) {
  const { runtime, s, features, solids, showToast, extrude, moveGizmo, holeCancelRef } = deps;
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
