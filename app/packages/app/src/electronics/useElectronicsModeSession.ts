import { createElement, useCallback } from 'react';
import {
  setElectronicsDataCommand,
  type ElectronicsProjectData,
  type ProjectDocument,
} from '@3da/core';
import { useElectronicsModeSession as useFeatureElectronicsModeSession } from '../../../features/electronics-mode/src/useElectronicsModeSession';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { AppRuntime } from '../runtime';
import { LazyElectronicsChrome } from './LazyElectronicsChrome';
import { loadElectronicsModeFeature } from './electronicsModeLoader';

export type ElectronicsModeSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

/** App wrapper hosting the feature-owned Electronics Mode session; UI/library chunk loads lazily. */
export function useElectronicsModeSession(deps: ElectronicsModeSessionDeps) {
  const { runtime, doc, showToast } = deps;
  const host = useAppFeatureHost({ runtime, showToast });

  const commitElectronics = useCallback(
    (next: ElectronicsProjectData, label: string) => {
      runtime.store.dispatch(setElectronicsDataCommand(next, label));
    },
    [runtime],
  );

  const session = useFeatureElectronicsModeSession({
    host,
    electronics: doc.electronics,
    onCommitElectronics: commitElectronics,
    onUndo: () => {
      runtime.toolManager.stepBack();
    },
    onRedo: () => {
      runtime.toolManager.stepForward();
    },
    renderChrome: (props) => createElement(LazyElectronicsChrome, props),
  });

  useRegisterFeatureSession(runtime.featureHostRegistry, {
    id: 'electronics-mode-session',
    featureId: 'electronics-mode',
    modeId: 'electronics',
    lazy: true,
    isActive: () => session.active,
  });

  const { enter: enterSession } = session;
  const enter = useCallback(async () => {
    await enterSession();
    await loadElectronicsModeFeature();
  }, [enterSession]);

  return { ...session, enter };
}

export type ElectronicsModeSession = ReturnType<typeof useElectronicsModeSession>;
