import { createElement, useCallback, useMemo } from 'react';
import type { Feature, ModelSelectionRef, NodeId, ProjectDocument } from '@3da/core';
import {
  useRevolveFeatureSession,
  type RevolveFeatureBridge,
  type RevolvePadBindings,
} from '../../../features/revolve/src/useRevolveSession';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import { resolveSelectedPartSketchId } from '../model/partSketchInput';
import type { BodyMeshView, RebuildController } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import { ghostAxisLabel } from './revolveGhostBinding';
import { getLoadedRevolveFeature, loadRevolveFeature } from './revolveLoader';
import { LazyRevolvePanel } from './LazyRevolvePanel';
import { isRevolvePadInvalid } from './revolveNumberPad';

export type { RevolvePadBindings };

export type RevolveSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly rebuild: RebuildController;
  readonly features: readonly Feature[];
  readonly componentId: NodeId;
  readonly hasRevolveProfile: boolean;
  readonly hasBodyExcept: (featureId: NodeId | null) => boolean;
  readonly meshes: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly kernelError: string | null;
  readonly onRetryKernel: () => void;
  readonly setSelectedFeatureId: (id: NodeId | null) => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setAppMode: (mode: 'model') => void;
  readonly startKernel: () => void;
  readonly onBeforeOpen: () => void;
};

const APP_REVOLVE_BRIDGE: RevolveFeatureBridge = {
  load: loadRevolveFeature,
  getLoaded: getLoadedRevolveFeature,
  renderPanel: (props) => createElement(LazyRevolvePanel, props),
};

/** App compat host connecting `useRevolveFeatureSession` onto `AppRuntime` ports. */
export function useRevolveSession(deps: RevolveSessionDeps) {
  const host = useAppFeatureHost({
    runtime: deps.runtime,
    getSelectedSolids: () => deps.selectedSolids,
    setAppMode: (mode) => {
      if (mode === 'model') deps.setAppMode('model');
    },
    showToast: deps.showToast,
  });

  const resolveSelectedSketchId = useCallback(
    () =>
      resolveSelectedPartSketchId({
        doc: deps.doc,
        selectedSolids: deps.selectedSolids,
        pickedSketchIds: deps.runtime.pickState.getSnapshot().pickedSketchIds,
      }),
    [deps.doc, deps.runtime.pickState, deps.selectedSolids],
  );

  const session = useRevolveFeatureSession(
    useMemo(
      () => ({
        host,
        doc: deps.doc,
        features: deps.features,
        componentId: deps.componentId,
        hasRevolveProfile: deps.hasRevolveProfile,
        hasBodyExcept: deps.hasBodyExcept,
        meshes: deps.meshes,
        selectedSolids: deps.selectedSolids,
        kernelStatus: deps.kernelStatus,
        kernelError: deps.kernelError,
        onRetryKernel: deps.onRetryKernel,
        setSelectedFeatureId: deps.setSelectedFeatureId,
        onBeforeOpen: deps.onBeforeOpen,
        resolveSelectedSketchId,
        formatGhostAxisLabel: ghostAxisLabel,
        featureBridge: APP_REVOLVE_BRIDGE,
      }),
      [
        deps.componentId,
        deps.doc,
        deps.features,
        deps.hasBodyExcept,
        deps.hasRevolveProfile,
        deps.kernelError,
        deps.kernelStatus,
        deps.meshes,
        deps.onBeforeOpen,
        deps.onRetryKernel,
        deps.selectedSolids,
        deps.setSelectedFeatureId,
        host,
        resolveSelectedSketchId,
      ],
    ),
  );

  useRegisterFeatureSession(deps.runtime.featureHostRegistry, {
    id: 'revolve-session',
    featureId: 'revolve',
    modeId: 'part',
    lazy: false,
    isActive: () => session.open,
  });

  return session;
}

export type RevolveSession = ReturnType<typeof useRevolveSession>;
export { isRevolvePadInvalid };
