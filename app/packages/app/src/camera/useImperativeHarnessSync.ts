import { useEffect, useRef, type RefObject } from 'react';
import { getFeatureFlagSnapshot, isFeatureEnabled, type CameraState } from '@3da/core';
import type { AppRuntime } from '../runtime';
import { buildHarnessOverlayAnchors } from '../testHarnessOverlays';

/** Serializes runtime imperative camera telemetry for the `?3da-test=1` harness DOM element. */
export function buildImperativeCameraStatsJson(runtime: AppRuntime): string {
  return JSON.stringify({
    active: isFeatureEnabled('imperativeCameraOverlays'),
    appRenderCount: runtime.getAppRenderCount(),
    ...runtime.imperativeCamera.getStats(),
  });
}

export function useImperativeHarnessSync(args: {
  readonly runtime: AppRuntime;
  readonly harnessRef: RefObject<HTMLPreElement | null>;
  readonly statsRef: RefObject<HTMLPreElement | null>;
  readonly stateWithoutCamera: Record<string, unknown>;
  readonly selectedPointId: string | null;
}): void {
  const { runtime, harnessRef, statsRef, stateWithoutCamera, selectedPointId } = args;
  const latestRef = useRef({ stateWithoutCamera, selectedPointId });
  latestRef.current = { stateWithoutCamera, selectedPointId };

  useEffect(() => {
    const syncStats = (): void => {
      if (!statsRef.current) return;
      statsRef.current.textContent = buildImperativeCameraStatsJson(runtime);
    };
    const syncHarnessState = (cam: CameraState): void => {
      syncStats();
      if (!harnessRef.current) return;
      const cur = latestRef.current;
      const doc = runtime.store.getDocument();
      const viewport = runtime.getCanvasSize();
      harnessRef.current.textContent = JSON.stringify({
        ...cur.stateWithoutCamera,
        camera: cam,
        overlays: buildHarnessOverlayAnchors(doc, cam, viewport, cur.selectedPointId),
        flagsFrozen: Object.isFrozen(getFeatureFlagSnapshot()),
      });
    };

    syncStats();
    if (!isFeatureEnabled('imperativeCameraOverlays')) {
      window.addEventListener('3da:sync-imperative-stats', syncStats);
      return () => {
        window.removeEventListener('3da:sync-imperative-stats', syncStats);
      };
    }

    syncHarnessState(runtime.imperativeCamera.getCamera());
    const unsubCam = runtime.imperativeCamera.subscribeFrame((cam) => {
      syncHarnessState(cam);
    }, 'overlay');
    const onStatsEvent = (): void => {
      syncHarnessState(runtime.imperativeCamera.getCamera());
    };
    window.addEventListener('3da:sync-imperative-stats', onStatsEvent);
    return () => {
      unsubCam();
      window.removeEventListener('3da:sync-imperative-stats', onStatsEvent);
    };
  }, [runtime, harnessRef, statsRef, stateWithoutCamera, selectedPointId]);
}
