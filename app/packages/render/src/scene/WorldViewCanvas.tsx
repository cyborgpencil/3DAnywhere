import { useEffect, useMemo, useRef, type ReactElement, type RefObject } from 'react';
import './worldView.css';
import type { SelectMode } from './selectionMarksData';
import type { WorldSceneInput } from './worldSceneDiff';
import { isFeatureEnabled, type CameraState, type TimeCursorStore, type Vec3 } from '@3da/core';
import { PerspectiveCamera, Scene, WebGLRenderer, type Camera } from 'three';
import { createMatchedThreeCamera, syncThreeCamera } from '../camera/syncThreeCamera';
import type { MoveGizmoRenderState } from '../gizmo/moveGizmoMath';
import type { CamOverlaySpec } from './camToolpathLayer';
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
import { configureWorldRenderer, studioBackground } from './worldLook';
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
    'data-grid-visible': props.showGrid !== false ? 'true' : 'false',
    'data-temp-grid-visible': props.tempSnapGrid ? 'true' : 'false',
    'data-temp-grid-view': props.tempSnapGrid?.view ?? 'none',
  };
}

export type WorldCanvasRenderStats = FrameSchedulerStats & {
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
};

function renderWorldStore(store: WorldRendererStore): void {
  store.renderer.render(store.scene, store.camera);
}

function attachCanvasStats(canvas: WorldCanvasElement, scheduler: FrameScheduler): void {
  canvas.renderStats = {
    get drawCount() {
      return scheduler.getStats().drawCount;
    },
    get rafDraws() {
      return scheduler.getStats().rafDraws;
    },
    get maxDrawsPerFrame() {
      return scheduler.getStats().maxDrawsPerFrame;
    },
    reset: () => {
      scheduler.resetStats();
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
      if (isFeatureEnabled('frameScheduler')) {
        store.scheduler.invalidate();
      } else {
        store.scheduler.recordUnscheduledDraw();
        renderWorldStore(store);
      }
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
  configureWorldRenderer(renderer, window.devicePixelRatio || 1);
  const scene = new Scene();
  scene.background = studioBackground();
  const camera = createMatchedThreeCamera(initialCamera);
  const world = createRetainedWorldScene(scene);
  const scheduler = createFrameScheduler({
    draw: () => {
      const store = storeRef.current;
      if (store) renderWorldStore(store);
    },
  });
  storeRef.current = { renderer, scene, camera, world, scheduler };
  attachCanvasStats(canvas, scheduler);
  const flushNow = (): void => {
    const store = storeRef.current;
    if (!store) return;
    if (isFeatureEnabled('frameScheduler')) {
      store.scheduler.flush();
    } else {
      store.scheduler.recordUnscheduledDraw();
      renderWorldStore(store);
    }
  };
  canvas.addEventListener('webglcontextrestored', flushNow);
  canvas.addEventListener('3da:prepare-capture', flushNow);
  return () => {
    canvas.removeEventListener('webglcontextrestored', flushNow);
    canvas.removeEventListener('3da:prepare-capture', flushNow);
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
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const storeRef = useRef<WorldRendererStore | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !props.visible) return undefined;
    return mountWorldCanvas(canvas, props.camera, storeRef);
    // Recreate the renderer when the world view becomes visible.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.visible]);

  useEffect(() => {
    const store = storeRef.current;
    if (!store || !props.visible) return;
    const wantPersp = props.camera.projection === 'perspective';
    if (wantPersp !== store.camera instanceof PerspectiveCamera) {
      store.camera = createMatchedThreeCamera(props.camera);
    }
    const plan = store.world.update({ ...props, pixelRatio: store.renderer.getPixelRatio() });
    if (!plan.redraw) return;
    if (plan.viewportChanged) {
      store.renderer.setSize(props.viewport.width, props.viewport.height, false);
    }
    syncThreeCamera(store.camera, props.camera, props.viewport);
    if (isFeatureEnabled('frameScheduler')) {
      store.scheduler.invalidate();
    } else {
      store.scheduler.recordUnscheduledDraw();
      renderWorldStore(store);
    }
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
