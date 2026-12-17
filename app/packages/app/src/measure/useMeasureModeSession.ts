import { createElement, useCallback } from 'react';
import type { ProjectDocument } from '@3da/core';
import { useMeasureModeSession as useFeatureMeasureModeSession } from '../../../features/measure-mode/src/useMeasureModeSession';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { AppRuntime } from '../runtime';
import { LazyMeasureChrome } from './LazyMeasureChrome';
import { loadMeasureModeFeature } from './measureModeLoader';

export type MeasureModeSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly onEnterDrawMode?: (() => void) | undefined;
};

/** App wrapper hosting the feature-owned Measure Mode (`Alt+9`) session; the chrome chunk loads lazily. */
export function useMeasureModeSession(deps: MeasureModeSessionDeps) {
  const { runtime, showToast, onEnterDrawMode } = deps;
  const host = useAppFeatureHost({ runtime, showToast });
  const session = useFeatureMeasureModeSession({
    host,
    renderChrome: (props) =>
      createElement(LazyMeasureChrome, {
        ...props,
        runtime,
        onEnterDrawMode: () => {
          session.exit();
          onEnterDrawMode?.();
        },
      }),
  });

  useRegisterFeatureSession(runtime.featureHostRegistry, {
    id: 'measure-mode-session',
    featureId: 'measure-mode',
    modeId: 'measure',
    lazy: true,
    isActive: () => session.active,
  });

  const { enter: enterSession } = session;
  const enter = useCallback(async () => {
    await enterSession();
    await loadMeasureModeFeature();
  }, [enterSession]);

  return { ...session, enter };
}

export type MeasureModeSession = ReturnType<typeof useMeasureModeSession>;
