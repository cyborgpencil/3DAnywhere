import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import {
  getImageNodes,
  getSketchNode,
  type CameraState,
  type ImageNode,
  type NodeId,
  type ProjectDocument,
  type ToolEvent,
  type Vec2Mm,
} from '@3da/core';
import { isComputeJobCancelledError } from '@3da/compute';
import type { ViewportRect } from '@3da/ui';
import type { ShowToast } from '../files/projectFileActions';
import { getImageEntry } from '../images/imageRegistry';
import type { AppRuntime } from '../runtime';
import type { ExtractedRaster } from './extractImagePixels';
import { LazyTraceChrome } from './LazyTraceChrome';
import type {
  TraceBoundarySource,
  TraceLayerTarget,
  TraceParams,
  TracePresetId,
  TraceResult,
} from './svgModeFeature';
import { getLoadedSvgModeFeature, loadSvgModeFeature } from './svgModeLoader';

const TRACE_IMAGE_JOB_KIND = 'svg-mode.trace-image';

const INITIAL_TRACE_PARAMS: TraceParams = {
  preset: 'logo',
  mode: 'outline',
  thresholdPct: 55,
  blurPx: 0,
  ignoreSpecksPx: 6,
  smoothingPct: 70,
  cornerAngleDeg: 60,
  simplifyMm: 0.05,
  fitTo: 'free-curves',
  invert: false,
  autoStraighten: false,
  skipText: false,
  putOn: 'same',
};

async function runTraceWorkerJob(
  deps: {
    readonly runtime: AppRuntime;
    readonly doc: ProjectDocument;
    readonly imageNode: ImageNode;
    readonly entry: NonNullable<ReturnType<typeof getImageEntry>>;
    readonly cacheKey: string;
    readonly rasterCacheRef: { current: Map<string, ExtractedRaster> };
    readonly boundaryMm: readonly Vec2Mm[];
    readonly excludePolysMm: readonly (readonly Vec2Mm[])[];
    readonly params: TraceParams;
  },
  isAlive: () => boolean,
  setTracing: (v: boolean) => void,
  setResult: (r: TraceResult | null) => void,
): Promise<void> {
  const { runtime, doc, imageNode, entry, cacheKey, rasterCacheRef } = deps;
  const mod = await loadSvgModeFeature();
  if (!isAlive()) return;
  let raster = rasterCacheRef.current.get(cacheKey);
  if (!raster) {
    const extracted = await mod.extractImagePixels(entry);
    if (!extracted || !isAlive()) return;
    raster = extracted;
    rasterCacheRef.current.set(cacheKey, raster);
  }
  mod.ensureTraceWorkerRegistered(runtime);
  const placement = mod.computeTraceImagePlacement(doc, imageNode, raster.width, raster.height);
  const handle = mod.createTraceImageJobRunner(runtime.compute).run({
    rgba: new Uint8ClampedArray(raster.rgba),
    width: raster.width,
    height: raster.height,
    placement,
    boundaryMm: deps.boundaryMm,
    excludePolysMm: deps.excludePolysMm,
    params: deps.params,
  });
  try {
    const out = await handle.promise;
    if (isAlive()) setResult(out);
  } catch (error: unknown) {
    if (isAlive() && !isComputeJobCancelledError(error)) setResult(null);
  } finally {
    if (isAlive()) setTracing(false);
  }
}

function useTracePreviewEffect(deps: {
  readonly open: boolean;
  readonly boundaryClosed: boolean;
  readonly selectedImageId: NodeId | null;
  readonly boundaryMm: readonly Vec2Mm[];
  readonly excludePolysMm: readonly (readonly Vec2Mm[])[];
  readonly params: TraceParams;
  readonly doc: ProjectDocument;
  readonly runtime: AppRuntime;
  readonly rasterCacheRef: { current: Map<string, ExtractedRaster> };
  readonly setTracing: (v: boolean) => void;
  readonly setResult: (r: TraceResult | null) => void;
}) {
  const {
    open,
    boundaryClosed,
    selectedImageId,
    boundaryMm,
    excludePolysMm,
    params,
    doc,
    runtime,
    rasterCacheRef,
    setTracing,
    setResult,
  } = deps;
  const imgNode = selectedImageId ? doc.nodes[selectedImageId] : undefined;
  const imageNode: ImageNode | null = imgNode?.kind === 'image' ? imgNode : null;

  useEffect(() => {
    if (!open || !boundaryClosed || !imageNode || boundaryMm.length < 3) {
      setResult(null);
      setTracing(false);
      return;
    }
    const entry = getImageEntry(imageNode.id);
    if (!entry || entry.status !== 'ready') {
      setResult(null);
      setTracing(false);
      return;
    }
    let alive = true;
    setTracing(true);
    const cacheKey = `${imageNode.id}:${String(entry.version)}`;
    void runTraceWorkerJob(
      {
        runtime,
        doc,
        imageNode,
        entry,
        cacheKey,
        rasterCacheRef,
        boundaryMm,
        excludePolysMm,
        params,
      },
      () => alive,
      setTracing,
      setResult,
    );
    return () => {
      alive = false;
      runtime.compute.cancelKey(TRACE_IMAGE_JOB_KIND, `trace:${imageNode.id}`);
    };
  }, [
    open,
    boundaryClosed,
    imageNode,
    boundaryMm,
    excludePolysMm,
    params,
    doc,
    runtime,
    rasterCacheRef,
    setTracing,
    setResult,
  ]);
}

function useTraceState() {
  const [open, setOpen] = useState(false);
  const [sketchId, setSketchId] = useState<NodeId | null>(null);
  const [selectedImageId, setSelectedImageId] = useState<NodeId | null>(null);
  const [targetLayerId, setTargetLayerId] = useState<NodeId | null>(null);
  const [boundarySource, setBoundarySource] = useState<TraceBoundarySource>('draw');
  const [boundaryMm, setBoundaryMm] = useState<Vec2Mm[]>([]);
  const [boundaryClosed, setBoundaryClosed] = useState(false);
  const [excludePolysMm, setExcludePolysMm] = useState<Vec2Mm[][]>([]);
  const [activeExcludeMm, setActiveExcludeMm] = useState<Vec2Mm[]>([]);
  const [drawingExclude, setDrawingExclude] = useState(false);
  const [hoverMm, setHoverMm] = useState<Vec2Mm | null>(null);
  const [params, setParams] = useState<TraceParams>(() => INITIAL_TRACE_PARAMS);
  const [result, setResult] = useState<TraceResult | null>(null);
  const [tracing, setTracing] = useState(false);
  const [allowOverCap, setAllowOverCap] = useState(false);

  const resetGeometry = useCallback(() => {
    setBoundaryMm([]);
    setBoundaryClosed(false);
    setExcludePolysMm([]);
    setActiveExcludeMm([]);
    setDrawingExclude(false);
    setResult(null);
    setAllowOverCap(false);
  }, []);

  return {
    open,
    setOpen,
    sketchId,
    setSketchId,
    selectedImageId,
    setSelectedImageId,
    targetLayerId,
    setTargetLayerId,
    boundarySource,
    setBoundarySource,
    boundaryMm,
    setBoundaryMm,
    boundaryClosed,
    setBoundaryClosed,
    excludePolysMm,
    setExcludePolysMm,
    activeExcludeMm,
    setActiveExcludeMm,
    drawingExclude,
    setDrawingExclude,
    hoverMm,
    setHoverMm,
    params,
    setParams,
    result,
    setResult,
    tracing,
    setTracing,
    allowOverCap,
    setAllowOverCap,
    resetGeometry,
  };
}

function commitTraceToDocument(
  runtime: AppRuntime,
  state: ReturnType<typeof useTraceState>,
  showToast: ShowToast,
): void {
  if (!state.sketchId || !state.result || state.result.primitives.length === 0) return;
  const mod = getLoadedSvgModeFeature();
  if (!mod) return;
  const committed = mod.applyTraceResult(
    runtime.store,
    state.sketchId,
    state.result,
    {
      putOn: state.params.putOn,
      selectedLayerId: state.targetLayerId ?? undefined,
      allowOverCap: state.allowOverCap,
    },
    runtime.nextId,
  );
  if (committed.exceededCap) {
    showToast('Exceeds 20,000 nodes — confirm Allow anyway or raise Simplify.', 'warn');
    return;
  }
  if (!committed.ok) {
    showToast('No geometry traced inside boundary.', 'warn');
    return;
  }
  mod.saveLastTraceParams(state.params);
  state.setOpen(false);
  state.setSketchId(null);
  state.resetGeometry();
  showToast(`Trace image · ${String(committed.entityCount)} entities added`);
}

function useTraceActions(deps: {
  readonly runtime: AppRuntime;
  readonly camera: CameraState;
  readonly showToast: ShowToast;
  readonly onBeforeOpen: () => void;
  readonly state: ReturnType<typeof useTraceState>;
}) {
  const { runtime, camera, showToast, onBeforeOpen, state } = deps;

  const cancelTrace = useCallback((): boolean => {
    if (!state.open) return false;
    state.setOpen(false);
    state.setSketchId(null);
    state.resetGeometry();
    return true;
  }, [state]);

  const openTrace = useCallback(() => {
    const curDoc = runtime.store.getDocument();
    const activeId = curDoc.activeSketchId;
    if (!activeId) {
      showToast('Open a sketch before using Trace image.', 'warn');
      return;
    }
    onBeforeOpen();
    runtime.toolManager.deactivate({ force: 'discard' });
    runtime.sketchSelection.clear();
    runtime.idleNodeController.clearSelection();
    const loaded = getLoadedSvgModeFeature();
    if (!loaded) {
      void loadSvgModeFeature()
        .then((mod) => {
          state.setParams(mod.loadLastTraceParams());
        })
        .catch(() => undefined);
    }
    const imgs = getImageNodes(curDoc);
    if (imgs.length === 0) showToast('Add an image in Outliner › Images before tracing.', 'warn');
    state.setSketchId(activeId);
    state.setSelectedImageId(imgs[imgs.length - 1]?.id ?? null);
    state.setTargetLayerId(null);
    state.setBoundarySource('draw');
    state.setParams(loaded ? loaded.loadLastTraceParams() : INITIAL_TRACE_PARAMS);
    state.resetGeometry();
    state.setOpen(true);
  }, [onBeforeOpen, runtime, showToast, state]);

  const applyTrace = useCallback(() => {
    if (!state.open || !state.sketchId) return;
    if (!state.boundaryClosed) {
      if (state.boundaryMm.length >= 3) state.setBoundaryClosed(true);
      return;
    }
    commitTraceToDocument(runtime, state, showToast);
  }, [runtime, showToast, state]);

  const onTap = useCallback(
    (event: ToolEvent): boolean => {
      if (!state.open || !state.sketchId) return false;
      if (event.kind === 'hover') {
        state.setHoverMm(runtime.projectToSketch(event.position));
        return false;
      }
      if (event.kind !== 'tap') return false;
      const mod = getLoadedSvgModeFeature();
      if (!mod) return false;
      return mod.handleTraceCanvasTap(
        runtime,
        camera,
        state,
        runtime.projectToSketch(event.position),
      );
    },
    [camera, runtime, state],
  );

  return { cancelTrace, openTrace, applyTrace, onTap };
}

function buildTraceChromeProps(
  doc: ProjectDocument,
  runtime: AppRuntime,
  camera: CameraState,
  viewport: ViewportRect,
  state: ReturnType<typeof useTraceState>,
  showToast: ShowToast,
  applyTrace: () => void,
  cancelTrace: () => boolean,
): ReactElement | null {
  const sketch = state.open && state.sketchId ? getSketchNode(doc, state.sketchId) : null;
  if (!state.open || !sketch) return null;
  return (
    <LazyTraceChrome
      runtime={runtime}
      doc={doc}
      sketch={sketch}
      camera={camera}
      viewport={viewport}
      images={getImageNodes(doc)}
      selectedImageId={state.selectedImageId}
      targetLayerId={state.targetLayerId}
      boundarySource={state.boundarySource}
      boundaryMm={state.boundaryMm}
      boundaryClosed={state.boundaryClosed}
      excludePolysMm={state.excludePolysMm}
      activeExcludeMm={state.activeExcludeMm}
      drawingExclude={state.drawingExclude}
      hoverMm={state.hoverMm}
      params={state.params}
      result={state.result}
      tracing={state.tracing}
      allowOverCap={state.allowOverCap}
      showToast={showToast}
      onSelectImage={state.setSelectedImageId}
      onSelectTargetLayer={(layerId, putOn: TraceLayerTarget) => {
        state.setTargetLayerId(layerId);
        state.setParams((p) => ({ ...p, putOn }));
      }}
      onChangeBoundarySource={(src) => {
        state.setBoundarySource(src);
        state.resetGeometry();
      }}
      onClearBoundary={state.resetGeometry}
      onToggleDrawExclude={() => {
        state.setDrawingExclude((v) => !v);
        state.setActiveExcludeMm([]);
      }}
      onClearExcludes={() => {
        state.setExcludePolysMm([]);
        state.setActiveExcludeMm([]);
        state.setDrawingExclude(false);
      }}
      onSelectPreset={(preset: Exclude<TracePresetId, 'custom'>) => {
        state.setAllowOverCap(false);
        const mod = getLoadedSvgModeFeature();
        if (mod) state.setParams((p) => mod.applyTracePreset(p, preset));
      }}
      onUpdateParams={(patch) => {
        state.setAllowOverCap(false);
        state.setParams((p) => ({ ...p, ...patch, preset: 'custom' }));
      }}
      onConfirmOverCap={() => {
        state.setAllowOverCap(true);
      }}
      onApply={applyTrace}
      onCancel={cancelTrace}
    />
  );
}

export function useTraceSession(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly showToast: ShowToast;
  readonly onBeforeOpen: () => void;
}) {
  const { runtime, doc, camera, viewport, showToast, onBeforeOpen } = deps;
  const state = useTraceState();
  const rasterCacheRef = useRef(new Map<string, ExtractedRaster>());
  const { cancelTrace, openTrace, applyTrace, onTap } = useTraceActions({
    runtime,
    camera,
    showToast,
    onBeforeOpen,
    state,
  });

  useEffect(() => {
    if (state.open && doc.activeSketchId !== state.sketchId) cancelTrace();
  }, [cancelTrace, doc.activeSketchId, state.open, state.sketchId]);

  useTracePreviewEffect({
    open: state.open,
    boundaryClosed: state.boundaryClosed,
    selectedImageId: state.selectedImageId,
    boundaryMm: state.boundaryMm,
    excludePolysMm: state.excludePolysMm,
    params: state.params,
    doc,
    runtime,
    rasterCacheRef,
    setTracing: state.setTracing,
    setResult: state.setResult,
  });

  const canApply =
    state.open &&
    ((!state.boundaryClosed && state.boundaryMm.length >= 3) ||
      (state.boundaryClosed &&
        state.result !== null &&
        state.result.primitives.length > 0 &&
        (!state.result.exceedsMaxNodes || state.allowOverCap)));

  return {
    open: state.open,
    canApply,
    openTrace,
    applyTrace,
    cancelTrace,
    onTap,
    renderChrome: () =>
      buildTraceChromeProps(
        doc,
        runtime,
        camera,
        viewport,
        state,
        showToast,
        applyTrace,
        cancelTrace,
      ),
  };
}

export type TraceSession = ReturnType<typeof useTraceSession>;
