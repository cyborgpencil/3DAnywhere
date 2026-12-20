import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import type { CameraState, Vec2Mm, Vec3 } from '@3da/core';
import type { PlaneFrame } from '../../../features/view-cube/src/index';
import { projectSketchToCanvas } from '../sketchProjection';
import {
  getLoadedWorldView,
  subscribeWorldViewLoaded,
  type WorldViewModule,
} from '../world/worldViewLoader';
import {
  assertInsideImperativeCameraProvider,
  isDevOrTestEnv,
  useLiveOverlayCamera,
  useOptionalImperativeCameraHost,
} from './useCameraSelectors';

export type ViewportSize = {
  readonly width: number;
  readonly height: number;
};

export type ProjectedViewportPoint = {
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
  readonly ndcZ: number;
};

export type ViewportProjector = {
  readonly camera: CameraState;
  readonly viewport: ViewportSize;
  readonly worldView: WorldViewModule | null;
  readonly projectWorldToScreen: (worldMm: Vec3) => ProjectedViewportPoint | null;
  readonly projectSketchToScreen: (
    ptMm: Vec2Mm,
    frame: PlaneFrame,
  ) => { readonly x: number; readonly y: number };
};

type ViewportOverlayContextValue = {
  readonly fallbackCamera: CameraState;
  readonly viewport: ViewportSize;
  readonly portalHost: HTMLDivElement | null;
};

const ViewportOverlayContext = createContext<ViewportOverlayContextValue | null>(null);

/**
 * Provider-scoped overlay host mounted inside `<ImperativeCameraProvider>`.
 * Supplies shared fallback camera/viewport context and a single fixed DOM layer for portaled viewport overlays.
 */
export function ViewportOverlayLayer(props: {
  readonly fallbackCamera: CameraState;
  readonly viewport: ViewportSize;
  readonly children: ReactNode;
}): ReactElement {
  const host = useOptionalImperativeCameraHost();
  assertInsideImperativeCameraProvider(host, 'ViewportOverlayLayer');
  const [portalHost, setPortalHost] = useState<HTMLDivElement | null>(null);
  const ctxValue = useMemo<ViewportOverlayContextValue>(
    () => ({
      fallbackCamera: props.fallbackCamera,
      viewport: props.viewport,
      portalHost,
    }),
    [props.fallbackCamera, props.viewport, portalHost],
  );

  return (
    <ViewportOverlayContext.Provider value={ctxValue}>
      {props.children}
      <div
        ref={setPortalHost}
        className="viewport-overlay-layer"
        data-testid="viewport-overlay-layer"
        data-viewport-width={props.viewport.width}
        data-viewport-height={props.viewport.height}
        style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 36 }}
      />
    </ViewportOverlayContext.Provider>
  );
}

/** Portals an active viewport overlay into `<ViewportOverlayLayer>` when mounted inside it. */
export function ViewportOverlayPortal(props: {
  readonly children: ReactNode;
}): ReactElement | null {
  const ctx = useContext(ViewportOverlayContext);
  if (ctx?.portalHost) {
    return createPortal(props.children, ctx.portalHost);
  }
  return <>{props.children}</>;
}

/**
 * Shared live-camera projector hook for viewport overlays rendered inside `<ImperativeCameraProvider>`.
 * Fails fast in dev/test when rendered outside `<ImperativeCameraProvider>`.
 */
export function useViewportProjector(
  fallbackCamera?: CameraState,
  viewport?: ViewportSize,
  active = true,
): ViewportProjector {
  const host = useOptionalImperativeCameraHost();
  assertInsideImperativeCameraProvider(host, 'useViewportProjector');
  const ctx = useContext(ViewportOverlayContext);
  const effectiveCamera = fallbackCamera ?? ctx?.fallbackCamera;
  const effectiveViewport = viewport ?? ctx?.viewport;
  if (!effectiveCamera || !effectiveViewport) {
    if (isDevOrTestEnv()) {
      throw new Error(
        'useViewportProjector requires camera and viewport arguments or a surrounding <ViewportOverlayLayer>.',
      );
    }
    throw new Error('Missing viewport projector camera or viewport.');
  }

  const camera = useLiveOverlayCamera(effectiveCamera, active);
  const worldView = useSyncExternalStore(subscribeWorldViewLoaded, getLoadedWorldView);

  const projectWorldToScreen = useCallback(
    (worldMm: Vec3): ProjectedViewportPoint | null =>
      worldView ? worldView.projectWorldToScreen(worldMm, camera, effectiveViewport) : null,
    [worldView, camera, effectiveViewport],
  );

  const projectSketchToScreen = useCallback(
    (ptMm: Vec2Mm, frame: PlaneFrame) =>
      projectSketchToCanvas(ptMm, effectiveViewport, camera, frame),
    [camera, effectiveViewport],
  );

  return useMemo<ViewportProjector>(
    () => ({
      camera,
      viewport: effectiveViewport,
      worldView,
      projectWorldToScreen,
      projectSketchToScreen,
    }),
    [camera, effectiveViewport, worldView, projectWorldToScreen, projectSketchToScreen],
  );
}
