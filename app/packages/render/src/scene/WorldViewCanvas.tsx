import { useEffect, useMemo, useRef, useState, type ReactElement, type RefObject } from 'react';
import './worldView.css';
import type { SelectMode } from './selectionMarksData';
import type { WorldSceneInput } from './worldSceneDiff';
import {
  isFeatureEnabled,
  type CameraState,
  type GhostEmphasis,
  type ImperativeCameraHost,
  type Pcb3dOverlaySpec,
  type RenderLookSpec,
  type TimeCursorStore,
  type Vec3,
  type WorldLineSeg,
  type WorldPointMark,
  type WorldPolyline,
} from '@3da/core';
import { PerspectiveCamera } from 'three';
import { createMatchedThreeCamera, syncThreeCamera } from '../camera/syncThreeCamera';
import type { WorldArtboardSpec } from './artboardLayer';
import type { MoveGizmoRenderState } from '../gizmo/moveGizmoMath';
import type { CamOverlaySpec } from './camToolpathLayer';
import type { PrintabilityOverlayVisual } from './printabilityOverlay';
import { createDisplaySceneLoop, type DisplayScene } from './displayScene';
import {
  createGpuContextController,
  type GpuContextController,
  type GpuContextSnapshot,
} from './gpuContextState';
import type { WorldPlanePreview } from './planePreview';
import type { WorldImageQuad } from './retainedImages';
import type { WorldScanCloud } from './retainedPoints';
import { toolPreviewExtent, type ToolPreviewSpec } from './toolPreviewSolids';
import {
  mountWorldCanvas,
  readWindowDpr,
  scheduleWorldDraw,
  syncRendererPixelRatio,
  type WorldCanvasElement,
  type WorldCanvasRenderStats,
  type WorldRendererStore,
} from './worldCanvasMount';
import { resolveSelectionOutlineWidthPx } from './selectionOutlinePass';
import { resolveWorldPixelRatio } from './worldLook';
import { formatWorldCanvasLabel } from './worldCanvasA11y';
import type { ModelSelectionRef, WorldSolidMesh } from './worldSolids';

export type { WorldCanvasElement, WorldCanvasRenderStats };

export type RenderPlaneFrame = {
  readonly origin: Vec3;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
};

export type { GhostEmphasis, WorldLineSeg, WorldPointMark, WorldPolyline };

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
  readonly artboards?: readonly WorldArtboardSpec[] | undefined;
  readonly scanClouds?: readonly WorldScanCloud[] | undefined;
  readonly toolPreview?: ToolPreviewSpec | null | undefined;
  readonly previewPlanes?: readonly WorldPlanePreview[] | undefined;
  readonly camOverlay?: CamOverlaySpec | null | undefined;
  readonly pcb3dOverlay?: Pcb3dOverlaySpec | null | undefined;
  readonly renderLook?: RenderLookSpec | null | undefined;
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
  /** Called whenever WebGL context status, loss count, or quality fallback changes. */
  readonly onGpuContextChange?: ((snapshot: GpuContextSnapshot) => void) | undefined;
  /** Incrementing token from the Retry action to recreate the canvas & WebGL context. */
  readonly gpuRetryToken?: number | undefined;
  /** Current workspace mode label surfaced on the canvas accessible name. */
  readonly a11yModeLabel?: string | undefined;
  /** Unified selection count surfaced on the canvas accessible name. */
  readonly a11ySelectionCount?: number | undefined;
  /** Explicit override for the canvas `aria-label`. */
  readonly a11yLabel?: string | undefined;
  /** True when active input or device uses coarse pointer (uses 4 px selection outline). */
  readonly coarsePointer?: boolean | undefined;
  /** P3-A imperative per-frame camera host bypassing React re-renders during orbit/pan/zoom. */
  readonly imperativeCamera?: ImperativeCameraHost | undefined;
};

function worldCanvasA11yProps(props: WorldViewCanvasProps) {
  const modeLabel = props.a11yModeLabel ?? '';
  const selectionCount = props.a11ySelectionCount ?? props.selectedSolids?.length ?? 0;
  const label =
    props.a11yLabel ??
    formatWorldCanvasLabel({
      modeLabel: props.a11yModeLabel,
      selectionCount,
      bodyCount: props.solids?.length ?? 0,
      selectMode: props.selectMode,
    });
  return {
    role: 'img' as const,
    'aria-label': label,
    'data-a11y-mode': modeLabel,
    'data-a11y-selection-count': selectionCount,
  };
}

function worldCanvasDataAttrs(props: WorldViewCanvasProps, previewExtent: string) {
  const previewOffset = props.toolPreview?.offsetMm;
  const previewOffsetAttr = previewOffset
    ? `${previewOffset.x.toFixed(1)},${previewOffset.y.toFixed(1)},${previewOffset.z.toFixed(1)}`
    : '';
  const previewScale = props.toolPreview?.scale;
  const previewScaleAttr = previewScale
    ? `${previewScale.x.toFixed(2)},${previewScale.y.toFixed(2)},${previewScale.z.toFixed(2)}`
    : '';
  const selectedBodyHandles: string[] = [];
  const seenBodyHandles = new Set<string>();
  for (const r of props.selectedSolids ?? []) {
    if (r.kind !== 'body' || seenBodyHandles.has(r.handleId)) continue;
    seenBodyHandles.add(r.handleId);
    selectedBodyHandles.push(r.handleId);
  }
  const visibleSolidsById = new Set(
    (props.solids ?? []).filter((s) => !s.preview).map((s) => s.handleId),
  );
  const selectedVisibleBodies = selectedBodyHandles.filter((h) => visibleSolidsById.has(h));
  const selectedBodyOutlines = selectedVisibleBodies.length;
  const selectedImages = (props.images ?? []).filter((img) => img.selected && !img.ghost);
  const activeImage = selectedImages.find((img) => img.active);
  const activeOutlineId =
    selectedVisibleBodies[selectedVisibleBodies.length - 1] ??
    (activeImage ? `image:${activeImage.id}` : '');
  const ghostOutlines = props.ghostOutlines ?? [];
  return {
    'data-artboard-count': props.artboards?.length ?? 0,
    'data-image-count': props.images?.length ?? 0,
    'data-image-preview': props.images?.some((img) => img.preview) ? 'true' : 'false',
    'data-outline-width-px': String(
      resolveSelectionOutlineWidthPx(props.viewport.width, Boolean(props.coarsePointer)),
    ),
    'data-selected-outline-count': selectedBodyOutlines + selectedImages.length,
    'data-active-outline-id': activeOutlineId,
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

function useDisplaySceneSubscription(
  visible: boolean,
  storeRef: RefObject<WorldRendererStore | null>,
  displayScene: DisplayScene | null | undefined,
  timeCursor: TimeCursorStore | null | undefined,
  onTimeCursorTick: ((timeSec: number, displayScene: DisplayScene) => void) | undefined,
): void {
  useEffect(() => {
    if (!visible || !displayScene) return undefined;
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

function useWorldCanvasLifecycle(args: {
  readonly visible: boolean;
  readonly camera: CameraState;
  readonly imperativeCamera: ImperativeCameraHost | undefined;
  readonly gpuRetryToken: number | undefined;
  readonly onGpuContextChange: ((snapshot: GpuContextSnapshot) => void) | undefined;
  readonly canvasRef: RefObject<HTMLCanvasElement | null>;
  readonly storeRef: RefObject<WorldRendererStore | null>;
}): { readonly gpuSnapshot: GpuContextSnapshot; readonly canvasGeneration: number } {
  const {
    visible,
    camera,
    imperativeCamera,
    gpuRetryToken,
    onGpuContextChange,
    canvasRef,
    storeRef,
  } = args;
  const isVisibleRef = useRef(visible);
  isVisibleRef.current = visible;
  const onGpuContextChangeRef = useRef(onGpuContextChange);
  onGpuContextChangeRef.current = onGpuContextChange;
  const [canvasGeneration, setCanvasGeneration] = useState(0);
  const gpuControllerRef = useRef<GpuContextController | null>(null);
  const [gpuSnapshot, setGpuSnapshot] = useState<GpuContextSnapshot>(() => {
    const controller = createGpuContextController((next) => {
      setGpuSnapshot(next);
      onGpuContextChangeRef.current?.(next);
    });
    gpuControllerRef.current = controller;
    return controller.getSnapshot();
  });

  const prevVisibleRef = useRef(visible);
  useEffect(() => {
    if (prevVisibleRef.current && !visible) {
      // Fresh hidden <canvas> ensures zero lingering WebGL context on the DOM node.
      setCanvasGeneration((gen) => gen + 1);
    }
    prevVisibleRef.current = visible;
  }, [visible]);

  const prevRetryTokenRef = useRef(gpuRetryToken ?? 0);
  useEffect(() => {
    const next = gpuRetryToken ?? 0;
    if (next > 0 && next !== prevRetryTokenRef.current) {
      prevRetryTokenRef.current = next;
      gpuControllerRef.current?.beginRetry();
      setCanvasGeneration((gen) => gen + 1);
    }
  }, [gpuRetryToken]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const gpuController = gpuControllerRef.current;
    if (!canvas || !visible || !gpuController) return undefined;
    return mountWorldCanvas({
      canvas,
      initialCamera:
        imperativeCamera && isFeatureEnabled('imperativeCameraOverlays')
          ? imperativeCamera.getCamera()
          : camera,
      storeRef,
      gpuController,
      imperativeCamera,
      isVisibleRef,
      requestRemount: () => {
        setCanvasGeneration((gen) => gen + 1);
      },
    });
    // Recreate the renderer when the world view becomes visible or Retry/fallback remounts it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, canvasGeneration]);

  return { gpuSnapshot, canvasGeneration };
}

function useImperativeWorldCameraSync(args: {
  readonly visible: boolean;
  readonly imperativeCamera: ImperativeCameraHost | undefined;
  readonly storeRef: RefObject<WorldRendererStore | null>;
  readonly canvasGeneration: number;
}): void {
  const { visible, imperativeCamera, storeRef, canvasGeneration } = args;
  useEffect(() => {
    if (!visible || !imperativeCamera || !isFeatureEnabled('imperativeCameraOverlays')) {
      return undefined;
    }
    const syncCamera = (cam: CameraState): void => {
      const store = storeRef.current;
      if (!store) return;
      const wantPersp = cam.projection === 'perspective';
      if (wantPersp !== store.camera instanceof PerspectiveCamera) {
        store.camera = createMatchedThreeCamera(cam);
      }
      const plan = store.world.updateCamera(cam);
      if (!plan.redraw) return;
      syncThreeCamera(store.camera, cam, store.lastViewport);
      scheduleWorldDraw(store);
    };
    syncCamera(imperativeCamera.getCamera());
    return imperativeCamera.subscribeFrame(syncCamera, 'world');
  }, [visible, imperativeCamera, storeRef, canvasGeneration]);
}

function useInteractionAdaptiveQuality(
  visible: boolean,
  subscribeInteraction: WorldViewCanvasProps['subscribeInteraction'],
  storeRef: { readonly current: WorldRendererStore | null },
): void {
  useEffect(() => {
    if (!visible || !subscribeInteraction) return undefined;
    return subscribeInteraction((event) => {
      const aq = storeRef.current?.adaptiveQuality;
      if (!aq) return;
      if (event === 'start') aq.setPointerActive(true);
      else if (event === 'end') aq.setPointerActive(false);
      else aq.pulse();
    });
  }, [visible, subscribeInteraction, storeRef]);
}

function syncRendererShadowMap(
  store: WorldRendererStore,
  renderLook?: RenderLookSpec | null,
): void {
  const wantShadows = Boolean(renderLook?.active && renderLook.softShadows);
  if (store.renderer.shadowMap.enabled === wantShadows) return;
  store.renderer.shadowMap.enabled = wantShadows;
  store.renderer.shadowMap.needsUpdate = true;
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
  const { gpuSnapshot, canvasGeneration } = useWorldCanvasLifecycle({
    visible,
    camera: props.camera,
    imperativeCamera: props.imperativeCamera,
    gpuRetryToken: props.gpuRetryToken,
    onGpuContextChange: props.onGpuContextChange,
    canvasRef,
    storeRef,
  });

  useImperativeWorldCameraSync({
    visible,
    imperativeCamera: props.imperativeCamera,
    storeRef,
    canvasGeneration,
  });

  useInteractionAdaptiveQuality(visible, subscribeInteraction, storeRef);

  useEffect(() => {
    const store = storeRef.current;
    if (!store || !props.visible) return;
    const liveCamera =
      props.imperativeCamera && isFeatureEnabled('imperativeCameraOverlays')
        ? props.imperativeCamera.getCamera()
        : props.camera;
    store.lastViewport = props.viewport;
    store.lastCoarsePointer = Boolean(props.coarsePointer);
    store.adaptiveQuality.setGizmoActive(Boolean(props.moveGizmo?.activeHandle));
    const wantPersp = liveCamera.projection === 'perspective';
    if (wantPersp !== store.camera instanceof PerspectiveCamera) {
      store.camera = createMatchedThreeCamera(liveCamera);
    }
    const restingDpr = resolveWorldPixelRatio(
      readWindowDpr(),
      false,
      store.qualityProfile.maxPixelRatio,
    );
    syncRendererShadowMap(store, props.renderLook);
    const plan = store.world.update({ ...props, camera: liveCamera, pixelRatio: restingDpr });
    if (!plan.redraw) return;
    if (plan.viewportChanged) {
      syncRendererPixelRatio(store, false);
      store.renderer.setSize(props.viewport.width, props.viewport.height, false);
    }
    syncThreeCamera(store.camera, liveCamera, props.viewport);
    scheduleWorldDraw(store);
  }, [props, canvasGeneration]);

  useDisplaySceneSubscription(
    props.visible,
    storeRef,
    props.displayScene,
    props.timeCursor,
    props.onTimeCursorTick,
  );

  const previewExtent = useMemo(() => toolPreviewExtent(props.toolPreview), [props.toolPreview]);
  const dataAttrs = worldCanvasDataAttrs(props, previewExtent);
  const a11yAttrs = worldCanvasA11yProps(props);

  return (
    <canvas
      key={canvasGeneration}
      ref={canvasRef}
      className={`world-view${props.visible ? ' world-view--active' : ''}`}
      data-testid="world-view-canvas"
      data-webgl-context={gpuSnapshot.status}
      data-quality-mode={gpuSnapshot.qualityMode}
      data-context-loss-count={gpuSnapshot.lossCount}
      data-context-released-count={gpuSnapshot.releasedCount}
      {...a11yAttrs}
      {...dataAttrs}
      width={Math.max(1, Math.floor(props.viewport.width))}
      height={Math.max(1, Math.floor(props.viewport.height))}
      hidden={!props.visible}
    />
  );
}
