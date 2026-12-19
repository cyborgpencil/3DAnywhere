import { createElement, useCallback, useEffect, type ReactNode } from 'react';
import type { ModeId } from '@3da/core';
import { useRenderModeSession as useFeatureRenderModeSession } from '../../../features/render-mode/src/useRenderModeSession';
import { useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { AppRuntime } from '../runtime';
import { applyOrbitStep } from '../sketchViewCubeHandlers';
import { getLoadedWorldView, loadWorldView } from '../world/worldViewLoader';
import { LazyRenderModeChrome } from './LazyRenderModeChrome';
import { loadRenderModeFeature } from './renderModeLoader';

export type RenderModeSessionDeps = {
  readonly runtime: AppRuntime;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly onReturnToMode: (targetMode: ModeId) => void;
};

/** App wrapper hosting the non-destructive Render Mode (`Alt+0`) session; chrome loads lazily. */
export function useRenderModeSession(deps: RenderModeSessionDeps) {
  const { runtime, showToast, onReturnToMode } = deps;
  const onTurntableStep = useCallback(
    (deltaYawRad: number) => {
      applyOrbitStep(runtime, 1, 0, (deltaYawRad * 180) / Math.PI);
    },
    [runtime],
  );
  const onCapturePng = useCallback(
    (scale: 1 | 2) => getLoadedWorldView()?.captureActiveWorldSnapshot(scale) ?? null,
    [],
  );
  const session = useFeatureRenderModeSession({
    showToast,
    onReturnToMode,
    onTurntableStep,
    onCapturePng,
  });

  useRegisterFeatureSession(runtime.featureHostRegistry, {
    id: 'render-mode-session',
    featureId: 'render-mode',
    modeId: 'render',
    lazy: true,
    isActive: () => session.active,
  });

  useEffect(
    () =>
      runtime.modeHost.registerSlot({
        id: 'render-mode-session',
        modeId: 'render',
        isActive: () => session.active,
        cancel: session.exitSilent,
      }),
    [runtime.modeHost, session.active, session.exitSilent],
  );

  const enter = useCallback(
    async (fromMode: ModeId, carvedStockAvailable: boolean) => {
      session.enter(fromMode, carvedStockAvailable);
      void loadWorldView().catch(() => undefined);
      await loadRenderModeFeature();
    },
    [session],
  );

  const renderChrome = useCallback((): ReactNode => {
    if (!session.active) return null;
    return createElement(LazyRenderModeChrome, session.chromeProps);
  }, [session.active, session.chromeProps]);

  return {
    ...session,
    enter,
    renderChrome,
  };
}

export type RenderModeSession = ReturnType<typeof useRenderModeSession>;
