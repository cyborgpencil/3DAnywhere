import { useEffect, useMemo, useRef, type ReactElement, type RefObject } from 'react';
import './worldView.css';
import type { SelectMode } from './selectionMarksData';
import type { WorldSceneInput } from './worldSceneDiff';
import { isFeatureEnabled, type CameraState, type TimeCursorStore, type Vec3 } from '@3da/core';
import { PerspectiveCamera, Scene, WebGLRenderer, type Camera } from 'three';
import { createMatchedThreeCamera, syncThreeCamera } from '../camera/syncThreeCamera';
import type { MoveGizmoRenderState } from '../gizmo/moveGizmoMath';
import type { CamOverlaySpec } from './camToolpathLayer';
import type { PrintabilityOverlayVisual } from './printabilityOverlay';
import {
  ADAPTIVE_RESTORE_DELAY_MS,
  createAdaptiveQualityController,
  type AdaptiveQualityController,
} from './adaptiveQuality';
import { createDisplaySceneLoop, type DisplayScene } from './displayScene';
import {
  createFrameScheduler,
  type FrameScheduler,
  type FrameSchedulerStats,
} from './frameScheduler';
import { createRetainedWorldScene, type RetainedWorldScene } from './retainedWorldScene';
import type { WorldPlanePreview } from './planePreview';
import type { WorldImageQuad } from './retainedImages';
import type { WorldScanCloud } from './retainedPoints';
import { toolPreviewExtent, type ToolPreviewSpec } from './toolPreviewSolids';
import { configureWorldRenderer, resolveWorldPixelRatio, studioBackground } from './worldLook';
import type { ModelSelectionRef, WorldSolidMesh } from './worldSolids';
export type RenderPlaneFrame = {
  readonly origin: Vec3;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
};

export type WorldLineSeg = {
  readonly start: Vec3;
  readonly end: Vec3;
  readonly preview?: boolean | undefined;
  readonly dashed?: boolean | undefined;
  readonly color?: number | undefined;
  /** Faint ghost line of an other-mode sketch the user turned back on. */
  readonly ghost?: boolean | undefined;
  /** Sketch this ghost line belongs to (lets hover and picking name it). */
  readonly sketchId?: string | undefined;
  /** Ghost line under the pointer (`hover`) or picked (`selected`): drawn brighter. */
  readonly emphasis?: GhostEmphasis | undefined;
};

export type GhostEmphasis = 'hover' | 'selected' | 'selected-orange' | 'ghost-hidden-orange';

export type WorldPolyline = {
  readonly points: readonly Vec3[];
  readonly preview?: boolean | undefined;
  readonly closed?: boolean | undefined;
  readonly ghost?: boolean | undefined;
  readonly sketchId?: string | undefined;
  readonly emphasis?: GhostEmphasis | undefined;
  /** Solid line color (sketch hover / selection in the 3D view); ghost lines use `emphasis`. */
  readonly color?: number | undefined;
};

export type WorldPointMark = {
  readonly position: Vec3;
  readonly selected?: boolean | undefined;
  readonly color?: number | undefined;
};

export type WorldInteractionEvent = 'start' | 'end' | 'pulse';

export type WorldViewCanvasProps = {
  readonly visible: boolean;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly frame: RenderPlaneFrame;
  readonly gridSizeMm: number;
  readonly lines: readonly WorldLineSeg[];
  readonly polylines: readonly WorldPolyline[];
  readonly points: readonly WorldPointMark[];
  readonly solids?: readonly WorldSolidMesh[] | undefined;
  readonly images?: readonly WorldImageQuad[] | undefined;
  readonly scanClouds?: readonly WorldScanCloud[] | undefined;
  readonly toolPreview?: ToolPreviewSpec | null | undefined;
  readonly previewPlanes?: readonly WorldPlanePreview[] | undefined;
  readonly camOverlay?: CamOverlaySpec | null | undefined;
  readonly printabilityOverlay?: PrintabilityOverlayVisual | null | undefined;
  readonly selectedSolids?: readonly ModelSelectionRef[] | undefined;
  readonly ghostOutlines?: readonly WorldSolidMesh[] | undefined;
  readonly moveGizmo?: MoveGizmoRenderState | null | undefined;
  readonly hoveredSolids?: readonly ModelSelectionRef[] | undefined;
  readonly showGrid?: boolean | undefined;
  readonly tempSnapGrid?: WorldSceneInput['tempSnapGrid'];
  /** Part-mode select mode from the selection bar (Vertex mode shows vertex dots). */
  readonly selectMode?: SelectMode | undefined;
  /** X-ray: see-through bodies; far-side vertex and edge marks show. */
  readonly xray?: boolean | undefined;
  /** Retained display scene for transform/visibility updates without geometry rebuilds. */
  readonly displayScene?: DisplayScene | null | undefined;
  /** Ephemeral time cursor driving continuous playback while playing. */
  readonly timeCursor?: TimeCursorStore | null | undefined;
  /** Evaluates display-scene transforms at `timeSec` during scrub or playback. */
  readonly onTimeCursorTick?: ((timeSec: number, displayScene: DisplayScene) => void) | undefined;
  /** Optional stream of orbit/drag start, end, and wheel/view-cube pulse events for `adaptiveDpr`. */
  readonly subscribeInteraction?:
    ((listener: (event: WorldInteractionEvent) => void) => () => void) | undefined;
};

function worldCanvasDataAttrs(props: WorldViewCanvasProps, previewExtent: string) {
  const previewOffset = props.toolPreview?.offsetMm;
  const previewOffsetAttr = previewOffset
    ? `${previewOffset.x.toFixed(1)},${previewOffset.y.toFixed(1)},${previewOffset.z.toFixed(1)}`
    : '';
  const previewScale = props.toolPreview?.scale;
  const previewScaleAttr = previewScale
    ? `${previewScale.x.toFixed(2)},${previewScale.y.toFixed(2)},${previewScale.z.toFixed(2)}`
    : '';
  const selectedBodyHandles = new Set(
    (props.selectedSolids ?? []).filter((r) => r.kind === 'body').map((r) => r.handleId),
  );
  const selectedBodyOutlines = (props.solids ?? []).filter(
    (s) => !s.preview && selectedBodyHandles.has(s.handleId),
  ).length;
  const ghostOutlines = props.ghostOutlines ?? [];
  return {
    'data-image-count': props.images?.length ?? 0,
    'data-image-preview': props.images?.some((img) => img.preview) ? 'true' : 'false',
    'data-scan-count': props.scanClouds?.filter((c) => c.visible).length ?? 0,
    'data-scan-points':
      props.scanClouds?.reduce((acc, c) => acc + (c.visible ? c.positions.length / 3 : 0), 0) ?? 0,
    'data-scan-triangles':
      props.scanClouds?.reduce(
        (acc, c) =>
          acc + (c.visible && c.reconstructedMesh ? c.reconstructedMesh.indices.length / 3 : 0),
        0,
      ) ?? 0,
    'data-solid-count': props.solids?.length ?? 0,
    'data-ghost-solids': props.solids?.filter((solid) => solid.ghost).length ?? 0,
    'data-selected-body-outlines': selectedBodyOutlines,
    'data-ghost-outlines': ghostOutlines.length,
    'data-ghost-outline-ids': ghostOutlines.map((s) => s.handleId).join(','),
    'data-ghost-lines':
      props.lines.filter((line) => line.ghost).length +
      props.polylines.filter((poly) => poly.ghost).length,
    'data-tool-preview': props.toolPreview?.tone ?? 'none',
    'data-tool-preview-meshes': props.toolPreview?.meshes.length ?? 0,
    'data-tool-preview-extent': previewExtent,
    'data-tool-preview-offset': previewOffsetAttr,
    'data-tool-preview-scale': previewScaleAttr,
    'data-preview-planes': props.previewPlanes?.length ?? 0,
    'data-select-mode': props.selectMode ?? 'body',
    'data-hover-kind': props.hoveredSolids?.[0]?.kind ?? '',
    'data-selected-count': props.selectedSolids?.length ?? 0,
    'data-selected-kind': props.selectedSolids?.[0]?.kind ?? '',
    'data-cam-stock': props.camOverlay?.stock ? 'true' : 'false',
    'data-cam-machine': props.camOverlay?.machine ? 'true' : 'false',
    'data-cam-segments': props.camOverlay?.segments?.length ?? 0,
    'data-cam-sim-mesh': props.camOverlay?.stockMesh ? 'true' : 'false',
    'data-cam-sim-backend': props.camOverlay?.simBackend ?? '',
    'data-printability-overlay': props.printabilityOverlay
      ? `overhangs=${String(Math.floor(props.printabilityOverlay.overhangPositions.length / 9))};thin=${String(Math.floor(props.printabilityOverlay.thinWallPositions.length / 9))};bed=${String(Math.floor(props.printabilityOverlay.bedContactPositions.length / 9))}`
      : 'off',
    'data-grid-visible': props.showGrid !== false ? 'true' : 'false',
    'data-temp-grid-visible': props.tempSnapGrid ? 'true' : 'false',
    'data-temp-grid-view': props.tempSnapGrid?.view ?? 'none',
  };
}

export type WorldCanvasRenderStats = FrameSchedulerStats & {
  readonly pixelRatio: number;
  readonly restingPixelRatio: number;
  readonly isInteracting: boolean;
  readonly reset: () => void;
};

export type WorldCanvasElement = HTMLCanvasElement & {
  renderStats?: WorldCanvasRenderStats | undefined;
};

type WorldRendererStore = {
  renderer: WebGLRenderer;
  camera: Camera;
  world: RetainedWorldScene;
  scene: Scene;
  scheduler: FrameScheduler;
  adaptiveQuality: AdaptiveQualityController;
};

function readWindowDpr(): number {
  return typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
}

function isDocumentHidden(): boolean {
  return isFeatureEnabled('adaptiveDpr') && typeof document !== 'undefined' && document.hidden;
}

function renderWorldStore(store: WorldRendererStore): void {
  store.renderer.render(store.scene, store.camera);
}

function scheduleWorldDraw(store: WorldRendererStore): void {
  if (isFeatureEnabled('frameScheduler')) {
    store.scheduler.invalidate();
  } else if (isDocumentHidden()) {
    store.scheduler.recordHiddenSkip();
  } else {
    store.scheduler.recordUnscheduledDraw();
    renderWorldStore(store);
  }
}

function syncRendererPixelRatio(store: WorldRendererStore, redrawOnChange: boolean): void {
  const interactive = isFeatureEnabled('adaptiveDpr') && store.adaptiveQuality.isInteractive();
  const target = resolveWorldPixelRatio(readWindowDpr(), interactive);
  if (Math.abs(store.renderer.getPixelRatio() - target) <= 1e-4) return;
  store.renderer.setPixelRatio(target);
  if (redrawOnChange) {
    scheduleWorldDraw(store);
  }
}

function attachCanvasStats(canvas: WorldCanvasElement, store: WorldRendererStore): void {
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
      return resolveWorldPixelRatio(readWindowDpr(), false);
    },
    get isInteracting() {
      return store.adaptiveQuality.isInteractive();
    },
    reset: () => {
      store.scheduler.resetStats();
    },
  };
}

function useDisplaySceneSubscription(
  visible: boolean,
  storeRef: RefObject<WorldRendererStore | null>,
  displayScene: DisplayScene | null | undefined,
  timeCursor: TimeCursorStore | null | undefined,
  onTimeCursorTick: ((timeSec: number, displayScene: DisplayScene) => void) | undefined,
): void {
  useEffect(() => {
    if (!visible || !displayScene || !isFeatureEnabled('displaySceneCursor')) return undefined;
    const renderNow = (): void => {
      const store = storeRef.current;
      if (!store) return;
      store.world.applyDisplayScene(displayScene);
      scheduleWorldDraw(store);
    };
    if (timeCursor) {
      const loop = createDisplaySceneLoop({
        cursor: timeCursor,
        displayScene,
        evaluateAtTime: onTimeCursorTick,
        onRender: renderNow,
      });
      return () => {
        loop.dispose();
      };
    }
    return displayScene.subscribe(renderNow);
  }, [visible, storeRef, displayScene, timeCursor, onTimeCursorTick]);
}

function mountWorldCanvas(
  canvas: WorldCanvasElement,
  initialCamera: CameraState,
  storeRef: RefObject<WorldRendererStore | null>,
): (() => void) | undefined {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false });
  } catch {
    return undefined;
  }
  configureWorldRenderer(renderer, readWindowDpr());
  const scene = new Scene();
  scene.background = studioBackground();
  const camera = createMatchedThreeCamera(initialCamera);
  const world = createRetainedWorldScene(scene);
  const scheduler = createFrameScheduler({
    draw: () => {
      const store = storeRef.current;
      if (store) renderWorldStore(store);
    },
    isHidden: isDocumentHidden,
  });
  const adaptiveQuality = createAdaptiveQualityController({
    isEnabled: () => isFeatureEnabled('adaptiveDpr'),
    restoreDelayMs: ADAPTIVE_RESTORE_DELAY_MS,
    onInteractiveChange: () => {
      const active = storeRef.current;
      if (active) syncRendererPixelRatio(active, true);
    },
  });
  const store: WorldRendererStore = { renderer, scene, camera, world, scheduler, adaptiveQuality };
  storeRef.current = store;
  attachCanvasStats(canvas, store);
  const flushNow = (): void => {
    const active = storeRef.current;
    if (!active) return;
    active.adaptiveQuality.restoreImmediate();
    syncRendererPixelRatio(active, false);
    if (isFeatureEnabled('frameScheduler')) {
      active.scheduler.flush();
    } else {
      active.scheduler.recordUnscheduledDraw();
      renderWorldStore(active);
    }
  };
  const onVisibilityChange = (): void => {
    const active = storeRef.current;
    if (!active || isDocumentHidden()) return;
    if (isFeatureEnabled('frameScheduler')) {
      active.scheduler.resume();
    } else if (active.scheduler.isDirty()) {
      active.scheduler.flush();
    }
  };
  canvas.addEventListener('webglcontextrestored', flushNow);
  canvas.addEventListener('3da:prepare-capture', flushNow);
  document.addEventListener('visibilitychange', onVisibilityChange);
  return () => {
    canvas.removeEventListener('webglcontextrestored', flushNow);
    canvas.removeEventListener('3da:prepare-capture', flushNow);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    adaptiveQuality.dispose();
    scheduler.dispose();
    delete canvas.renderStats;
    world.dispose();
    renderer.dispose();
    storeRef.current = null;
  };
}

/**
 * Three.js world view of the active sketch plane, grid, sketched entities and solids.
 * Retained: the scene is kept between renders, only layers whose inputs changed are
 * rebuilt, and a frame is drawn only when something visible changed.
 */
export function WorldViewCanvas(props: WorldViewCanvasProps): ReactElement {
  const { visible, subscribeInteraction } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const storeRef = useRef<WorldRendererStore | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !visible) return undefined;
    return mountWorldCanvas(canvas, props.camera, storeRef);
    // Recreate the renderer when the world view becomes visible.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useEffect(() => {
    if (!visible || !subscribeInteraction) return undefined;
    return subscribeInteraction((event) => {
      const aq = storeRef.current?.adaptiveQuality;
      if (!aq) return;
      if (event === 'start') aq.setPointerActive(true);
      else if (event === 'end') aq.setPointerActive(false);
      else aq.pulse();
    });
  }, [visible, subscribeInteraction]);

  useEffect(() => {
    const store = storeRef.current;
    if (!store || !props.visible) return;
    store.adaptiveQuality.setGizmoActive(Boolean(props.moveGizmo?.activeHandle));
    const wantPersp = props.camera.projection === 'perspective';
    if (wantPersp !== store.camera instanceof PerspectiveCamera) {
      store.camera = createMatchedThreeCamera(props.camera);
    }
    const restingDpr = resolveWorldPixelRatio(readWindowDpr(), false);
    const plan = store.world.update({ ...props, pixelRatio: restingDpr });
    if (!plan.redraw) return;
    if (plan.viewportChanged) {
      syncRendererPixelRatio(store, false);
      store.renderer.setSize(props.viewport.width, props.viewport.height, false);
    }
    syncThreeCamera(store.camera, props.camera, props.viewport);
    scheduleWorldDraw(store);
  }, [props]);

  useDisplaySceneSubscription(
    props.visible,
    storeRef,
    props.displayScene,
    props.timeCursor,
    props.onTimeCursorTick,
  );

  const previewExtent = useMemo(() => toolPreviewExtent(props.toolPreview), [props.toolPreview]);
  const dataAttrs = worldCanvasDataAttrs(props, previewExtent);

  return (
    <canvas
      ref={canvasRef}
      className={`world-view${props.visible ? ' world-view--active' : ''}`}
      data-testid="world-view-canvas"
      {...dataAttrs}
      width={Math.max(1, Math.floor(props.viewport.width))}
      height={Math.max(1, Math.floor(props.viewport.height))}
      hidden={!props.visible}
    />
  );
}
