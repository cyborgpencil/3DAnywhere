import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  createElement,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  isFeatureEnabled,
  type CameraProjection,
  type CameraState,
  type ImperativeCameraHost,
  type Vec3,
} from '@3da/core';
import { viewModeFromCamera } from '../../../features/view-cube/src/index';
import type { AppRuntime } from '../runtime';

export type DiscreteCameraState = {
  readonly projection: CameraProjection;
  readonly viewMode: 'sketch' | '3d-view';
};

const ImperativeCameraContext = createContext<ImperativeCameraHost | null>(null);

/** Provides the singleton `ImperativeCameraHost` to active overlay leaves without triggering re-renders. */
export function ImperativeCameraProvider(props: {
  readonly host: ImperativeCameraHost;
  readonly children: ReactNode;
}): ReactElement {
  return createElement(ImperativeCameraContext.Provider, { value: props.host }, props.children);
}

export function useOptionalImperativeCameraHost(): ImperativeCameraHost | null {
  return useContext(ImperativeCameraContext);
}

/**
 * Subscribes a React subtree ONLY to discrete camera properties (`projection`, `viewLabel`, `viewMode`),
 * ignoring continuous pan/orbit/zoom camera moves when `imperativeCameraOverlays` is enabled.
 */
export function useDiscreteCameraState(
  runtime: AppRuntime,
  activePlaneNormal: Vec3 | null,
): DiscreteCameraState {
  const cachedRef = useRef<DiscreteCameraState | null>(null);
  const normalX = activePlaneNormal?.x ?? null;
  const normalY = activePlaneNormal?.y ?? null;
  const normalZ = activePlaneNormal?.z ?? null;

  const getSnapshot = useCallback((): DiscreteCameraState => {
    const cam = runtime.store.getCamera();
    const viewMode =
      normalX !== null && normalY !== null && normalZ !== null
        ? viewModeFromCamera(cam, { x: normalX, y: normalY, z: normalZ })
        : '3d-view';
    const prev = cachedRef.current;
    if (prev && prev.projection === cam.projection && prev.viewMode === viewMode) {
      return prev;
    }
    const next: DiscreteCameraState = {
      projection: cam.projection,
      viewMode,
    };
    cachedRef.current = next;
    return next;
  }, [runtime, normalX, normalY, normalZ]);

  return useSyncExternalStore(runtime.store.subscribeCamera, getSnapshot);
}

function subscribeNever(): () => void {
  return () => undefined;
}

/** Subscribes to full store camera updates only while `imperativeCameraOverlays` is disabled. */
export function useLegacyOrImperativeCamera(runtime: AppRuntime): CameraState {
  const imperative = isFeatureEnabled('imperativeCameraOverlays');
  const legacyCamera = useSyncExternalStore(
    imperative ? subscribeNever : runtime.store.subscribeCamera,
    runtime.store.getCamera,
  );
  return imperative ? runtime.store.getCamera() : legacyCamera;
}

/** Returns true in Vite dev or Vitest test environments where provider errors must fail fast. */
export function isDevOrTestEnv(): boolean {
  return import.meta.env.DEV || import.meta.env.MODE === 'test';
}

/** Throws in dev/test when a provider-scoped overlay hook/layer renders outside ImperativeCameraProvider. */
export function assertInsideImperativeCameraProvider(
  host: ImperativeCameraHost | null,
  callerName: string,
): void {
  if (!host && isDevOrTestEnv()) {
    throw new Error(
      `${callerName} must be called inside <ImperativeCameraProvider>; move overlay hooks into a leaf component under ViewportOverlayLayer.`,
    );
  }
}

/** Subscribes to per-frame camera updates from an explicit `ImperativeCameraHost`. */
export function useImperativeHostCamera(
  host: ImperativeCameraHost | null,
  fallbackCamera: CameraState,
  active = true,
): CameraState {
  const imperativeActive = Boolean(active && host && isFeatureEnabled('imperativeCameraOverlays'));
  const [liveCamera, setLiveCamera] = useState<CameraState>(() =>
    imperativeActive && host ? host.getCamera() : fallbackCamera,
  );

  useEffect(() => {
    if (!imperativeActive || !host) return undefined;
    setLiveCamera(host.getCamera());
    return host.subscribeFrame((cam) => {
      setLiveCamera(cam);
    }, 'overlay');
  }, [imperativeActive, host]);

  return imperativeActive ? liveCamera : fallbackCamera;
}

/**
 * Subscribes a mounted active-tool overlay leaf to per-frame camera updates outside React root.
 * Throws in dev/test when rendered outside `<ImperativeCameraProvider>` instead of silently using a stale camera.
 * When `active` is false or `imperativeCameraOverlays` is disabled, holds zero camera listeners.
 */
export function useLiveOverlayCamera(fallbackCamera: CameraState, active = true): CameraState {
  const host = useContext(ImperativeCameraContext);
  assertInsideImperativeCameraProvider(host, 'useLiveOverlayCamera');
  return useImperativeHostCamera(host, fallbackCamera, active);
}
