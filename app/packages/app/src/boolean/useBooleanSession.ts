import { createElement, useMemo } from 'react';
import type {
  BooleanFeature,
  Feature,
  ModelSelectionRef,
  NodeId,
  ProjectDocument,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import {
  useBooleanFeatureSession,
  type BooleanFeatureBridge,
  type BooleanSession,
} from '../../../features/boolean/src/useBooleanSession';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { BodyMeshView, RebuildController } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import { getLoadedBooleanFeature, loadBooleanFeature } from './booleanFeatureLoader';
import { LazyBooleanPanel } from './LazyBooleanPanel';

export type { BooleanSession };

export type BooleanSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly rebuild: RebuildController;
  readonly features: readonly Feature[];
  readonly meshes: readonly BodyMeshView[];
  readonly lastResult: RebuildResult | null;
  readonly previewResult: RebuildResult | null;
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly isDesktopInput: boolean;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setAppMode: (mode: 'model') => void;
  readonly startKernel: () => void;
  readonly onBeforeOpen: () => void;
  readonly onSelectFeature: (featureId: NodeId | null) => void;
};

const APP_BOOLEAN_BRIDGE: BooleanFeatureBridge = {
  load: loadBooleanFeature,
  getLoaded: getLoadedBooleanFeature,
  renderPanel: (props) => createElement(LazyBooleanPanel, props),
};

/** App compat host connecting `useBooleanFeatureSession` onto `AppRuntime` ports. */
export function useBooleanSession(deps: BooleanSessionDeps): BooleanSession {
  const host = useAppFeatureHost({
    runtime: deps.runtime,
    getSelectedSolids: () => deps.selectedSolids,
    setAppMode: (mode) => {
      if (mode === 'model') deps.setAppMode('model');
    },
    showToast: deps.showToast,
  });

  const session = useBooleanFeatureSession(
    useMemo(
      () => ({
        host,
        doc: deps.doc,
        features: deps.features,
        meshes: deps.meshes,
        lastResult: deps.lastResult,
        previewResult: deps.previewResult,
        selectedSolids: deps.selectedSolids,
        isDesktopInput: deps.isDesktopInput,
        onBeforeOpen: deps.onBeforeOpen,
        onSelectFeature: deps.onSelectFeature,
        featureBridge: APP_BOOLEAN_BRIDGE,
      }),
      [
        deps.doc,
        deps.features,
        deps.isDesktopInput,
        deps.lastResult,
        deps.meshes,
        deps.onBeforeOpen,
        deps.onSelectFeature,
        deps.previewResult,
        deps.selectedSolids,
        host,
      ],
    ),
  );

  useRegisterFeatureSession(deps.runtime.featureHostRegistry, {
    id: 'boolean-session',
    featureId: 'boolean',
    modeId: 'part',
    lazy: false,
    isActive: () => session.open,
  });

  return session;
}

export type { BooleanFeature };
