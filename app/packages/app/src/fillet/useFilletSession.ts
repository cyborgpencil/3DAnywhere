import { useMemo } from 'react';
import type { Feature, FilletFeature, ModelSelectionRef, NodeId } from '@3da/core';
import type { SelectionBarMode } from '@3da/ui';
import {
  useFilletFeatureSession,
  type FilletFeatureBridge,
  type FilletSession,
} from '../../../features/fillet/src/useFilletSession';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { BodyMeshView, RebuildController } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import { getLoadedFilletFeature, loadFilletFeature } from './filletLoader';

export type { FilletSession };

export type FilletSessionDeps = {
  readonly runtime: AppRuntime;
  readonly rebuild: RebuildController;
  readonly features: readonly Feature[];
  readonly meshes: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly setSelectedSolids: (fn: (current: ModelSelectionRef[]) => ModelSelectionRef[]) => void;
  readonly selectMode: SelectionBarMode;
  readonly onSelectMode: (mode: SelectionBarMode) => void;
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly previewError: string | null;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setAppMode: (mode: 'model') => void;
  readonly startKernel: () => void;
  readonly setSelectedFeatureId: (id: NodeId | null) => void;
};

const APP_FILLET_BRIDGE: FilletFeatureBridge = {
  load: loadFilletFeature,
  getLoaded: getLoadedFilletFeature,
};

/** App compat host connecting `useFilletFeatureSession` onto `AppRuntime` ports. */
export function useFilletSession(deps: FilletSessionDeps): FilletSession {
  const host = useAppFeatureHost({
    runtime: deps.runtime,
    getSelectedSolids: () => deps.selectedSolids,
    setSelectedSolids: deps.setSelectedSolids,
    getSelectMode: () => deps.selectMode,
    setSelectMode: (mode) => {
      deps.onSelectMode(mode);
    },
    setAppMode: (mode) => {
      if (mode === 'model') deps.setAppMode('model');
    },
    showToast: deps.showToast,
  });

  const session = useFilletFeatureSession(
    useMemo(
      () => ({
        host,
        features: deps.features,
        meshes: deps.meshes,
        selectedSolids: deps.selectedSolids,
        selectMode: deps.selectMode,
        kernelStatus: deps.kernelStatus,
        previewError: deps.previewError,
        setSelectedFeatureId: deps.setSelectedFeatureId,
        featureBridge: APP_FILLET_BRIDGE,
      }),
      [
        deps.features,
        deps.kernelStatus,
        deps.meshes,
        deps.previewError,
        deps.selectedSolids,
        deps.selectMode,
        deps.setSelectedFeatureId,
        host,
      ],
    ),
  );

  useRegisterFeatureSession(deps.runtime.featureHostRegistry, {
    id: 'fillet-session',
    featureId: 'fillet',
    modeId: 'part',
    lazy: false,
    isActive: () => session.draft !== null,
  });

  return session;
}

export type { FilletFeature };
