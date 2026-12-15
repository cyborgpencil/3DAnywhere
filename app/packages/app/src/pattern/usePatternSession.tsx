import { useMemo, type ReactElement } from 'react';
import type {
  Feature,
  LinearPatternFeature,
  ModelSelectionRef,
  NodeId,
  ProjectDocument,
} from '@3da/core';
import {
  usePatternFeatureSession,
  type PatternFeatureBridge,
  type PatternSessionAdapters,
} from '../../../features/pattern/src/usePatternSession';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { BodyMeshView, RebuildController } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge, useNumberPadControls } from '../useSketchNumberPad';
import { getLoadedPatternFeature, loadPatternFeature } from './patternFeatureLoader';
import { createPatternNumberPadBridge } from './patternNumberPad';
import { buildPatternPanelElement } from './PatternSessionPanel';
import { resolvePatternViewportPatch } from './patternViewportPick';

export type PatternSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly rebuild: RebuildController;
  readonly features: readonly Feature[];
  readonly meshes: readonly BodyMeshView[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly outlinerNodeId: NodeId | null;
  readonly timelineFeatureId: NodeId | null;
  readonly kernelStatus: 'idle' | 'loading' | 'ready' | 'error';
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setAppMode: (mode: 'model') => void;
  readonly startKernel: () => void;
  readonly onBeforeOpen: () => void;
  readonly onSelectFeature: (id: NodeId) => void;
};

export type PatternSession = {
  readonly open: boolean;
  readonly editingFeatureId: NodeId | null;
  readonly canPattern: boolean;
  readonly hint: string | null;
  readonly bridge: CustomNumberPadBridge;
  readonly openPattern: (feature?: LinearPatternFeature) => void;
  readonly onPickEdgeHit: (hit: ModelSelectionRef | null) => void;
  readonly applyPattern: () => void;
  readonly cancelPattern: () => boolean;
  readonly renderPanel: (
    pad: ReturnType<typeof useNumberPadControls>,
    showKeypadButton: boolean | undefined,
  ) => ReactElement | null;
};

const APP_PATTERN_BRIDGE: PatternFeatureBridge = {
  load: loadPatternFeature,
  getLoaded: getLoadedPatternFeature,
  renderPanel: (args) =>
    buildPatternPanelElement({
      ...args,
      pad: args.pad as ReturnType<typeof useNumberPadControls>,
    }),
};

/** App compat host connecting `usePatternFeatureSession` onto `AppRuntime` ports. */
export function usePatternSession(deps: PatternSessionDeps): PatternSession {
  const host = useAppFeatureHost({
    runtime: deps.runtime,
    getSelectedSolids: () => deps.selectedSolids,
    setAppMode: (mode) => {
      if (mode === 'model') deps.setAppMode('model');
    },
    showToast: deps.showToast,
  });

  const adapters = useMemo<PatternSessionAdapters<CustomNumberPadBridge>>(
    () => ({
      resolveViewportPatch: (current, hit) => resolvePatternViewportPatch(deps, current, hit),
      createNumberPadBridge: (args) =>
        createPatternNumberPadBridge({
          ...args,
          getUnits: () => deps.runtime.store.getDocument().units,
        }),
      syncExternalPreview: (draftOpen, editingFeatureId, tone) => {
        deps.runtime.model.externalToolPreview.set(draftOpen ? { editingFeatureId, tone } : null);
      },
    }),
    [deps],
  );

  const session = usePatternFeatureSession<CustomNumberPadBridge>({
    host,
    doc: deps.doc,
    features: deps.features,
    meshes: deps.meshes,
    selectedSolids: deps.selectedSolids,
    outlinerNodeId: deps.outlinerNodeId,
    timelineFeatureId: deps.timelineFeatureId,
    kernelStatus: deps.kernelStatus,
    onBeforeOpen: deps.onBeforeOpen,
    onSelectFeature: deps.onSelectFeature,
    featureBridge: APP_PATTERN_BRIDGE,
    adapters,
  });

  useRegisterFeatureSession(deps.runtime.featureHostRegistry, {
    id: 'pattern-session',
    featureId: 'pattern',
    modeId: 'part',
    lazy: false,
    isActive: () => session.open,
  });

  return session;
}
