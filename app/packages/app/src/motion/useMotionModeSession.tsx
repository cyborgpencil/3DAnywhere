import { useCallback, useEffect, useRef } from 'react';
import type { ProjectDocument } from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import {
  useMotionModeSession as useFeatureMotionModeSession,
  useMotionSessionState,
} from '../../../features/motion-mode/src/useMotionModeSession';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { AppRuntime } from '../runtime';
import { LazyMotionChrome } from './LazyMotionChrome';
import { loadMotionModeFeature } from './motionModeLoader';
import { useBoxMotionPreview } from './useBoxMotionPreview';
import { useMotionDisplay } from './useMotionDisplay';

export type MotionModeSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly solids: readonly WorldSolidMesh[];
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

/** App wrapper hosting the lazily loaded feature-owned Motion Mode (`Alt+7`) session. */
export function useMotionModeSession(deps: MotionModeSessionDeps) {
  const { runtime, doc, solids, showToast } = deps;
  const host = useAppFeatureHost({ runtime, showToast });
  const state = useMotionSessionState({
    doc,
    solids,
    loadFeature: loadMotionModeFeature,
  });

  const { timeCursor, display } = useMotionDisplay(
    {
      doc,
      solids,
      active: state.active,
      draftJoint: state.draftJoint,
      overrides: state.overrides,
      previewMotion: state.preview?.motion ?? null,
    },
    state.clearOverrides,
  );

  const enterRef = useRef<() => Promise<void>>(() => Promise.resolve(undefined));
  const enterMotionMode = useCallback(() => enterRef.current(), []);

  const boxPreview = useBoxMotionPreview({
    runtime,
    doc,
    motionActive: state.active,
    preview: state.preview,
    setPreview: state.setPreview,
    timeCursor,
    ensureLoaded: async () => {
      await state.ensureLoaded();
      return loadMotionModeFeature();
    },
    enterMotionMode,
    showToast,
  });

  const session = useFeatureMotionModeSession({
    host,
    doc,
    state,
    timeCursor,
    display,
    boxPreview,
    renderChrome: (props) => <LazyMotionChrome {...props} />,
  });

  useEffect(() => {
    enterRef.current = session.enter;
  }, [session.enter]);

  useRegisterFeatureSession(runtime.featureHostRegistry, {
    id: 'motion-mode-session',
    featureId: 'motion-mode',
    modeId: 'motion',
    lazy: true,
    isActive: () => session.active,
  });

  return session;
}

export type MotionModeSession = ReturnType<typeof useMotionModeSession>;
