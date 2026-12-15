import { type RefObject } from 'react';
import { isFeatureEnabled, type CameraState } from '@3da/core';
import { Scene, WebGLRenderer, type Camera } from 'three';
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
import { createRetainedWorldScene, type RetainedWorldScene } from './retainedWorldScene';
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
  readonly reset: () => void;
};

export type WorldCanvasElement = HTMLCanvasElement & {
  renderStats?: WorldCanvasRenderStats | undefined;
};

export type WorldRendererStore = {
  renderer: WebGLRenderer;
  camera: Camera;
  world: RetainedWorldScene;
  scene: Scene;
  scheduler: FrameScheduler;
  adaptiveQuality: AdaptiveQualityController;
  qualityProfile: GpuQualityProfile;
  contextLost: boolean;
};

export function readWindowDpr(): number {
  return typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
}

export function isDocumentHidden(): boolean {
  return isFeatureEnabled('adaptiveDpr') && typeof document !== 'undefined' && document.hidden;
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
}

export function scheduleWorldDraw(store: WorldRendererStore): void {
  if (store.contextLost) return;
  if (isFeatureEnabled('frameScheduler')) {
    store.scheduler.invalidate();
  } else if (isDocumentHidden()) {
    store.scheduler.recordHiddenSkip();
  } else {
    store.scheduler.recordUnscheduledDraw();
    renderWorldStore(store);
  }
}

export function syncRendererPixelRatio(store: WorldRendererStore, redrawOnChange: boolean): void {
  const interactive = isFeatureEnabled('adaptiveDpr') && store.adaptiveQuality.isInteractive();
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
): void {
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
    reset: () => {
      store.scheduler.resetStats();
    },
  };
}

function flushWorldStoreNow(store: WorldRendererStore): void {
  if (store.contextLost) return;
  store.adaptiveQuality.restoreImmediate();
  syncRendererPixelRatio(store, false);
  if (isFeatureEnabled('frameScheduler')) {
    store.scheduler.flush();
  } else {
    store.scheduler.recordUnscheduledDraw();
    renderWorldStore(store);
  }
}

function attachCanvasContextListeners(args: {
  readonly canvas: WorldCanvasElement;
  readonly storeRef: RefObject<WorldRendererStore | null>;
  readonly gpuController: GpuContextController;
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
    const { needsQualityRemount } = gpuController.recordContextRestored(active.qualityProfile.mode);
    if (needsQualityRemount) {
      requestRemount();
      return;
    }
    flushWorldStoreNow(active);
  };
  const onPrepareCapture = (): void => {
    const active = storeRef.current;
    if (active) flushWorldStoreNow(active);
  };
  const onVisibilityChange = (): void => {
    const active = storeRef.current;
    if (!active || active.contextLost || isDocumentHidden()) return;
    if (isFeatureEnabled('frameScheduler')) {
      active.scheduler.resume();
    } else if (active.scheduler.isDirty()) {
      active.scheduler.flush();
    }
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

export function mountWorldCanvas(args: {
  readonly canvas: WorldCanvasElement;
  readonly initialCamera: CameraState;
  readonly storeRef: RefObject<WorldRendererStore | null>;
  readonly gpuController: GpuContextController;
  readonly isVisibleRef: RefObject<boolean>;
  readonly requestRemount: () => void;
}): (() => void) | undefined {
  const { canvas, initialCamera, storeRef, gpuController, isVisibleRef, requestRemount } = args;
  const baseProfile = gpuQualityProfile(gpuController.getSnapshot().qualityMode);
  const qualityProfile = isAntialiasDisabledByUrl()
    ? { ...baseProfile, antialias: false }
    : baseProfile;
  const renderer = createRendererForCanvas(canvas, qualityProfile, gpuController);
  if (!renderer) return undefined;
  configureWorldRenderer(renderer, readWindowDpr(), qualityProfile.maxPixelRatio);
  refreshWorldLookTextures();
  const scene = new Scene();
  scene.background = studioBackground();
  const camera = createMatchedThreeCamera(initialCamera);
  const world = createRetainedWorldScene(scene);
  const scheduler = createFrameScheduler({
    draw: () => {
      const store = storeRef.current;
      if (store) renderWorldStore(store);
    },
    isHidden: () => isDocumentHidden() || Boolean(storeRef.current?.contextLost),
  });
  const adaptiveQuality = createAdaptiveQualityController({
    isEnabled: () => isFeatureEnabled('adaptiveDpr'),
    restoreDelayMs: ADAPTIVE_RESTORE_DELAY_MS,
    onInteractiveChange: () => {
      const active = storeRef.current;
      if (active) syncRendererPixelRatio(active, true);
    },
  });
  const store: WorldRendererStore = {
    renderer,
    scene,
    camera,
    world,
    scheduler,
    adaptiveQuality,
    qualityProfile,
    contextLost: false,
  };
  storeRef.current = store;
  attachCanvasStats(canvas, store, gpuController);
  let disposing = false;
  const removeListeners = attachCanvasContextListeners({
    canvas,
    storeRef,
    gpuController,
    isDisposing: () => disposing,
    requestRemount,
  });
  gpuController.markReady();
  return () => {
    disposing = true;
    removeListeners();
    adaptiveQuality.dispose();
    scheduler.dispose();
    delete canvas.renderStats;
    world.dispose();
    renderer.dispose();
    releaseRendererContext(() => renderer.getContext());
    storeRef.current = null;
    if (!isVisibleRef.current) {
      gpuController.markReleased();
    }
  };
}
