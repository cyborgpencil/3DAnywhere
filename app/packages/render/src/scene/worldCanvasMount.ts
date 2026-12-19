import { type RefObject } from 'react';
import { isFeatureEnabled, type CameraState, type ImperativeCameraHost } from '@3da/core';
import { PCFShadowMap, Scene, WebGLRenderer, type Camera } from 'three';
import { createMatchedThreeCamera } from '../camera/syncThreeCamera';
import {
  ADAPTIVE_RESTORE_DELAY_MS,
  createAdaptiveQualityController,
  type AdaptiveQualityController,
} from './adaptiveQuality';
import {
  createFrameScheduler,
  type FrameScheduler,
  type FrameSchedulerStats,
} from './frameScheduler';
import {
  gpuQualityProfile,
  readContextLossReason,
  releaseRendererContext,
  type GpuContextController,
  type GpuQualityMode,
  type GpuQualityProfile,
} from './gpuContextState';
import {
  createWorldRenderBackend,
  probeRenderBackendCapabilities,
  type RenderBackendController,
  type RenderBackendKind,
} from './renderBackend';
import { createRetainedWorldScene, type RetainedWorldScene } from './retainedWorldScene';
import { createSelectionOutlinePass, type SelectionOutlinePass } from './selectionOutlinePass';
import { refreshRenderModeTextures } from './renderModeLook';
import {
  configureWorldRenderer,
  refreshWorldLookTextures,
  resolveWorldPixelRatio,
  studioBackground,
} from './worldLook';

export type WorldCanvasRenderStats = FrameSchedulerStats & {
  readonly pixelRatio: number;
  readonly restingPixelRatio: number;
  readonly isInteracting: boolean;
  readonly qualityMode: GpuQualityMode;
  readonly antialias: boolean;
  readonly contextLost: boolean;
  readonly lossCount: number;
  readonly backend: RenderBackendKind;
  readonly requestedBackend: RenderBackendKind;
  readonly backendFallbackReason: string | null;
  readonly backendFallbackCount: number;
  readonly webgpuAvailable: boolean;
  readonly offscreenCanvasAvailable: boolean;
  readonly simulateBackendFallback: (reason?: string) => boolean;
  readonly imperativeCameraPasses: number;
  readonly imperativeCameraActive: boolean;
  readonly reset: () => void;
};

export type WorldCanvasElement = HTMLCanvasElement & {
  renderStats?: WorldCanvasRenderStats | undefined;
  captureRenderSnapshot?: ((scale?: 1 | 2) => string | null) | undefined;
};

export type WorldRendererStore = {
  renderer: WebGLRenderer;
  camera: Camera;
  world: RetainedWorldScene;
  scene: Scene;
  scheduler: FrameScheduler;
  adaptiveQuality: AdaptiveQualityController;
  qualityProfile: GpuQualityProfile;
  backendController: RenderBackendController | null;
  outlinePass: SelectionOutlinePass;
  lastViewport: { readonly width: number; readonly height: number };
  lastCoarsePointer: boolean;
  contextLost: boolean;
};

export function readWindowDpr(): number {
  return typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
}

export function isDocumentHidden(): boolean {
  return typeof document !== 'undefined' && document.hidden;
}

function isAntialiasDisabledByUrl(): boolean {
  try {
    if (typeof window === 'undefined' || typeof window.location.search !== 'string') return false;
    const raw = new URLSearchParams(window.location.search).get('antialias');
    return raw === '0' || raw === 'false';
  } catch {
    return false;
  }
}

export function renderWorldStore(store: WorldRendererStore): void {
  if (store.contextLost) return;
  store.renderer.render(store.scene, store.camera);
  const outline = store.world.getSelectionOutlineData();
  if (outline.targets.length > 0) {
    store.outlinePass.render({
      renderer: store.renderer,
      camera: store.camera,
      occluders: outline.occluders,
      targets: outline.targets,
      viewport: store.lastViewport,
      pixelRatio: store.renderer.getPixelRatio(),
      coarsePointer: store.lastCoarsePointer,
      xray: outline.xray,
    });
  }
}

export function scheduleWorldDraw(store: WorldRendererStore): void {
  if (store.contextLost) return;
  store.scheduler.invalidate();
}

export function syncRendererPixelRatio(store: WorldRendererStore, redrawOnChange: boolean): void {
  const interactive = store.adaptiveQuality.isInteractive();
  const target = resolveWorldPixelRatio(
    readWindowDpr(),
    interactive,
    store.qualityProfile.maxPixelRatio,
  );
  if (Math.abs(store.renderer.getPixelRatio() - target) <= 1e-4) return;
  store.renderer.setPixelRatio(target);
  if (redrawOnChange) {
    scheduleWorldDraw(store);
  }
}

function attachCanvasStats(
  canvas: WorldCanvasElement,
  store: WorldRendererStore,
  gpuController: GpuContextController,
  imperativeCamera?: ImperativeCameraHost,
): void {
  const staticCaps = probeRenderBackendCapabilities(canvas);
  canvas.renderStats = {
    get drawCount() {
      return store.scheduler.getStats().drawCount;
    },
    get rafDraws() {
      return store.scheduler.getStats().rafDraws;
    },
    get maxDrawsPerFrame() {
      return store.scheduler.getStats().maxDrawsPerFrame;
    },
    get skippedHiddenDraws() {
      return store.scheduler.getStats().skippedHiddenDraws;
    },
    get pixelRatio() {
      return store.renderer.getPixelRatio();
    },
    get restingPixelRatio() {
      return resolveWorldPixelRatio(readWindowDpr(), false, store.qualityProfile.maxPixelRatio);
    },
    get isInteracting() {
      return store.adaptiveQuality.isInteractive();
    },
    get qualityMode() {
      return store.qualityProfile.mode;
    },
    get antialias() {
      return store.qualityProfile.antialias;
    },
    get contextLost() {
      return store.contextLost;
    },
    get lossCount() {
      return gpuController.getSnapshot().lossCount;
    },
    get backend() {
      return store.backendController?.getState().active ?? 'webgl2';
    },
    get requestedBackend() {
      return store.backendController?.getState().requested ?? 'webgl2';
    },
    get backendFallbackReason() {
      return store.backendController?.getState().fallbackReason ?? null;
    },
    get backendFallbackCount() {
      return store.backendController?.getState().fallbackCount ?? 0;
    },
    get webgpuAvailable() {
      return store.backendController?.getState().capabilities.webgpu ?? staticCaps.webgpu;
    },
    get offscreenCanvasAvailable() {
      return (
        store.backendController?.getState().capabilities.offscreenCanvas ??
        staticCaps.offscreenCanvas
      );
    },
    simulateBackendFallback: (reason?: string) =>
      store.backendController ? store.backendController.triggerFallback(reason) : false,
    get imperativeCameraPasses() {
      return imperativeCamera?.getStats().framePasses ?? 0;
    },
    get imperativeCameraActive() {
      return Boolean(imperativeCamera && isFeatureEnabled('imperativeCameraOverlays'));
    },
    reset: () => {
      store.scheduler.resetStats();
      imperativeCamera?.resetStats();
    },
  };
}

function flushWorldStoreNow(store: WorldRendererStore): void {
  if (store.contextLost) return;
  store.adaptiveQuality.restoreImmediate();
  syncRendererPixelRatio(store, false);
  store.scheduler.flush();
}

function attachCanvasContextListeners(args: {
  readonly canvas: WorldCanvasElement;
  readonly storeRef: RefObject<WorldRendererStore | null>;
  readonly gpuController: GpuContextController;
  readonly imperativeCamera?: ImperativeCameraHost | undefined;
  readonly isDisposing: () => boolean;
  readonly requestRemount: () => void;
}): () => void {
  const { canvas, storeRef, gpuController, isDisposing, requestRemount } = args;
  const onContextLost = (event: Event): void => {
    event.preventDefault();
    if (isDisposing()) return;
    const active = storeRef.current;
    if (active) active.contextLost = true;
    gpuController.recordContextLost(readContextLossReason(event));
  };
  const onContextRestored = (): void => {
    if (isDisposing()) return;
    const active = storeRef.current;
    if (!active) return;
    active.contextLost = false;
    refreshWorldLookTextures();
    refreshRenderModeTextures();
    const { needsQualityRemount } = gpuController.recordContextRestored(active.qualityProfile.mode);
    if (needsQualityRemount) {
      requestRemount();
      return;
    }
    flushWorldStoreNow(active);
  };
  const onPrepareCapture = (): void => {
    if (isFeatureEnabled('imperativeCameraOverlays')) {
      args.imperativeCamera?.flush();
    }
    const active = storeRef.current;
    if (active) flushWorldStoreNow(active);
  };
  const onVisibilityChange = (): void => {
    const active = storeRef.current;
    if (!active || active.contextLost || isDocumentHidden()) return;
    active.scheduler.resume();
  };
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);
  canvas.addEventListener('3da:prepare-capture', onPrepareCapture);
  document.addEventListener('visibilitychange', onVisibilityChange);
  return () => {
    canvas.removeEventListener('webglcontextlost', onContextLost);
    canvas.removeEventListener('webglcontextrestored', onContextRestored);
    canvas.removeEventListener('3da:prepare-capture', onPrepareCapture);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };
}

function createRendererForCanvas(
  canvas: WorldCanvasElement,
  qualityProfile: ReturnType<typeof gpuQualityProfile>,
  gpuController: GpuContextController,
): WebGLRenderer | undefined {
  try {
    return new WebGLRenderer({
      canvas,
      antialias: qualityProfile.antialias,
      alpha: false,
      powerPreference: qualityProfile.powerPreference,
    });
  } catch {
    gpuController.recordContextLost('Could not create WebGL context');
    return undefined;
  }
}

function initCanvasBackend(args: {
  readonly canvas: WorldCanvasElement;
  readonly qualityProfile: ReturnType<typeof gpuQualityProfile>;
  readonly gpuController: GpuContextController;
  readonly requestRemount: () => void;
}): {
  readonly renderer: WebGLRenderer;
  readonly backendController: RenderBackendController | null;
} | null {
  if (isFeatureEnabled('renderBackend')) {
    const mounted = createWorldRenderBackend({
      canvas: args.canvas,
      qualityProfile: args.qualityProfile,
      gpuController: args.gpuController,
      onFallback: () => {
        args.requestRemount();
      },
    });
    if (!mounted) return null;
    args.canvas.dataset.renderBackend = mounted.controller.getState().active;
    return { renderer: mounted.adapter.renderer, backendController: mounted.controller };
  }
  const renderer = createRendererForCanvas(args.canvas, args.qualityProfile, args.gpuController);
  if (!renderer) return null;
  args.canvas.dataset.renderBackend = 'webgl2';
  return { renderer, backendController: null };
}

function buildWorldStore(args: {
  readonly canvas: WorldCanvasElement;
  readonly initialCamera: CameraState;
  readonly renderer: WebGLRenderer;
  readonly backendController: RenderBackendController | null;
  readonly qualityProfile: GpuQualityProfile;
  readonly storeRef: RefObject<WorldRendererStore | null>;
}): WorldRendererStore {
  configureWorldRenderer(args.renderer, readWindowDpr(), args.qualityProfile.maxPixelRatio);
  args.renderer.shadowMap.type = PCFShadowMap;
  refreshWorldLookTextures();
  refreshRenderModeTextures();
  const scene = new Scene();
  scene.background = studioBackground();
  const camera = createMatchedThreeCamera(args.initialCamera);
  const world = createRetainedWorldScene(scene);
  const scheduler = createFrameScheduler({
    draw: () => {
      const s = args.storeRef.current;
      if (s) renderWorldStore(s);
    },
    isHidden: () => isDocumentHidden() || Boolean(args.storeRef.current?.contextLost),
  });
  const adaptiveQuality = createAdaptiveQualityController({
    isEnabled: () => true,
    restoreDelayMs: ADAPTIVE_RESTORE_DELAY_MS,
    onInteractiveChange: () => {
      const active = args.storeRef.current;
      if (active) syncRendererPixelRatio(active, true);
    },
  });
  return {
    renderer: args.renderer,
    scene,
    camera,
    world,
    scheduler,
    adaptiveQuality,
    qualityProfile: args.qualityProfile,
    backendController: args.backendController,
    outlinePass: createSelectionOutlinePass(),
    lastViewport: {
      width: Math.max(1, args.canvas.width),
      height: Math.max(1, args.canvas.height),
    },
    lastCoarsePointer: false,
    contextLost: false,
  };
}

let activeWorldCanvasRef: WorldCanvasElement | null = null;

/** Captures a PNG data URL from the active mounted world canvas without DOM querying. */
export function captureActiveWorldSnapshot(scale: 1 | 2 = 1): string | null {
  const canvas = activeWorldCanvasRef;
  if (!canvas || typeof canvas.captureRenderSnapshot !== 'function') return null;
  canvas.dispatchEvent(new CustomEvent('3da:prepare-capture'));
  return canvas.captureRenderSnapshot(scale);
}

function attachSnapshotCapture(
  canvas: WorldCanvasElement,
  storeRef: RefObject<WorldRendererStore | null>,
): void {
  activeWorldCanvasRef = canvas;
  canvas.captureRenderSnapshot = (scale: 1 | 2 = 1): string | null => {
    const active = storeRef.current;
    if (!active || active.contextLost) return null;
    const prevDpr = active.renderer.getPixelRatio();
    const targetDpr = Math.min(3, Math.max(prevDpr, scale));
    if (Math.abs(targetDpr - prevDpr) > 1e-3) active.renderer.setPixelRatio(targetDpr);
    active.renderer.render(active.scene, active.camera);
    let dataUrl: string | null;
    try {
      dataUrl = canvas.toDataURL('image/png');
    } catch {
      dataUrl = null;
    }
    if (Math.abs(targetDpr - prevDpr) > 1e-3) {
      active.renderer.setPixelRatio(prevDpr);
      scheduleWorldDraw(active);
    }
    return dataUrl;
  };
}

export function mountWorldCanvas(args: {
  readonly canvas: WorldCanvasElement;
  readonly initialCamera: CameraState;
  readonly storeRef: RefObject<WorldRendererStore | null>;
  readonly gpuController: GpuContextController;
  readonly imperativeCamera?: ImperativeCameraHost | undefined;
  readonly isVisibleRef: RefObject<boolean>;
  readonly requestRemount: () => void;
}): (() => void) | undefined {
  const {
    canvas,
    initialCamera,
    storeRef,
    gpuController,
    imperativeCamera,
    isVisibleRef,
    requestRemount,
  } = args;
  const baseProfile = gpuQualityProfile(gpuController.getSnapshot().qualityMode);
  const qualityProfile = isAntialiasDisabledByUrl()
    ? { ...baseProfile, antialias: false }
    : baseProfile;
  const mountedBackend = initCanvasBackend({
    canvas,
    qualityProfile,
    gpuController,
    requestRemount,
  });
  if (!mountedBackend) return undefined;
  const store = buildWorldStore({
    canvas,
    initialCamera,
    renderer: mountedBackend.renderer,
    backendController: mountedBackend.backendController,
    qualityProfile,
    storeRef,
  });
  storeRef.current = store;
  attachCanvasStats(canvas, store, gpuController, imperativeCamera);
  attachSnapshotCapture(canvas, storeRef);
  let disposing = false;
  const removeListeners = attachCanvasContextListeners({
    canvas,
    storeRef,
    gpuController,
    imperativeCamera,
    isDisposing: () => disposing,
    requestRemount,
  });
  gpuController.markReady();
  return () => {
    disposing = true;
    removeListeners();
    store.adaptiveQuality.dispose();
    store.scheduler.dispose();
    delete canvas.renderStats;
    delete canvas.captureRenderSnapshot;
    if (activeWorldCanvasRef === canvas) activeWorldCanvasRef = null;
    store.outlinePass.dispose();
    store.world.dispose();
    store.renderer.dispose();
    releaseRendererContext(() => store.renderer.getContext());
    storeRef.current = null;
    if (!isVisibleRef.current) gpuController.markReleased();
  };
}
