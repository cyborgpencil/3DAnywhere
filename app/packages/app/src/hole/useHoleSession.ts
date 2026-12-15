import { useMemo } from 'react';
import type {
  CameraState,
  Feature,
  HoleFeature,
  ModelSelectionRef,
  NodeId,
  ProjectDocument,
  WorldSolidMesh,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import {
  useHoleFeatureSession,
  type HoleFeatureBridge,
  type HoleSession,
  type HoleSessionAdapters,
} from '../../../features/hole/src/useHoleSession';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { BodyMeshView, RebuildController } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import { scheduleRefSnapPreload } from '../snap/refSnapLoader';
import { clearUniversalSnap } from '../snap/universalSnapHelper';
import { getLoadedWorldView } from '../world/worldViewLoader';
import {
  dragHolePointInDraft,
  recomputeHolePointForReferenceOffset,
} from './holeFaceReferencePick';
import { getLoadedHoleFeature, loadHoleFeature } from './holeFeatureLoader';
import {
  commitHoleWithModule,
  createInitialHoleDraft,
  draftFromExistingHole,
  findFeatureName,
  findSolidBboxForBody,
  handleHoleCanvasClick,
  handleHoleCanvasHover,
  projectPointerOntoHolePlane,
} from './holeSessionHelpers';
import { useHoleReferenceActions } from './useHoleReferenceActions';

export type { HoleSession };

export type HoleSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly rebuild: RebuildController;
  readonly features: readonly Feature[];
  readonly componentId: NodeId;
  readonly solids: readonly WorldSolidMesh[];
  readonly meshes: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly lastRebuild: RebuildResult | null;
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setAppMode: (mode: 'model') => void;
  readonly startKernel: () => void;
};

const APP_HOLE_BRIDGE: HoleFeatureBridge = {
  load: loadHoleFeature,
  getLoaded: getLoadedHoleFeature,
};

function useHoleSessionAdapters(deps: HoleSessionDeps): HoleSessionAdapters {
  return useMemo<HoleSessionAdapters>(() => {
    const withLiveCamera = (): HoleSessionDeps => ({
      ...deps,
      camera: deps.runtime.store.getCamera(),
    });
    return {
      createInitialDraft: () =>
        createInitialHoleDraft({
          ...deps,
          pickedSketchIds: deps.runtime.pickState.getSnapshot().pickedSketchIds,
        }),
      draftFromExisting: (feature) => draftFromExistingHole(deps.doc, deps.lastRebuild, feature),
      recomputeReferenceOffset: (draft, nextOffset, nextOffsetY) =>
        recomputeHolePointForReferenceOffset(draft, null, nextOffset, nextOffsetY),
      dragPointInDraft: dragHolePointInDraft,
      projectPointerOntoPlane: (plane, pointPx, bypassSnap) => {
        const worldView = getLoadedWorldView();
        if (!worldView) return null;
        return projectPointerOntoHolePlane(
          worldView,
          deps.runtime.store.getCamera(),
          deps.viewport,
          plane,
          pointPx,
          bypassSnap,
        );
      },
      handleCanvasClick: (draftRef, pointPx, selectedPointIndex, setSelectedPointIndex, commit) => {
        handleHoleCanvasClick(
          withLiveCamera(),
          draftRef,
          pointPx,
          selectedPointIndex,
          setSelectedPointIndex,
          commit,
        );
      },
      handleCanvasHover: (draftRef, pointPx, setHoverState) => {
        handleHoleCanvasHover(withLiveCamera(), draftRef, pointPx, setHoverState);
      },
      commitWithModule: (mod, current, editId, onSuccess, storedFeature) => {
        commitHoleWithModule(deps, mod, current, editId, onSuccess, storedFeature);
      },
      findSolidBboxForBody: (bodyId) => findSolidBboxForBody(deps.meshes, bodyId) ?? null,
      findFeatureName,
      scheduleRefSnapPreload,
      clearUniversalSnap,
      useReferenceActions: (draftRef, selectedPointRef, setSelectedPointIndex, commit) =>
        useHoleReferenceActions(deps, draftRef, selectedPointRef, setSelectedPointIndex, commit),
    };
  }, [deps]);
}

/** App compat host connecting `useHoleFeatureSession` onto `AppRuntime` ports and snap adapters. */
export function useHoleSession(deps: HoleSessionDeps): HoleSession {
  const host = useAppFeatureHost({
    runtime: deps.runtime,
    getSelectedSolids: () => deps.selectedSolids,
    setAppMode: (mode) => {
      if (mode === 'model') deps.setAppMode('model');
    },
    showToast: deps.showToast,
  });

  const adapters = useHoleSessionAdapters(deps);

  const session = useHoleFeatureSession(
    useMemo(
      () => ({
        host,
        doc: deps.doc,
        features: deps.features,
        meshes: deps.meshes,
        kernelStatus: deps.kernelStatus,
        featureBridge: APP_HOLE_BRIDGE,
        adapters,
      }),
      [adapters, deps.doc, deps.features, deps.kernelStatus, deps.meshes, host],
    ),
  );

  useRegisterFeatureSession(deps.runtime.featureHostRegistry, {
    id: 'hole-session',
    featureId: 'hole',
    modeId: 'part',
    lazy: false,
    isActive: () => session.open,
  });

  return session;
}

export type { HoleFeature };
