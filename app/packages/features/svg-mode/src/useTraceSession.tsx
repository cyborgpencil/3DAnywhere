import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getImageNodes,
  type FeatureHostContext,
  type ImageNode,
  type NodeId,
  type ProjectDocument,
  type ToolEvent,
  type Vec2Mm,
} from '@3da/core';
import { isComputeJobCancelledError } from '@3da/compute';
import type { TraceBoundarySource } from './trace/TracePanel';
import type { TraceParams, TraceResult } from './trace/traceTypes';
import {
  INITIAL_TRACE_PARAMS,
  TRACE_IMAGE_JOB_KIND,
  buildTraceChromeElement,
  type TraceFeatureSessionDeps,
  type TraceRasterData,
  type TraceSessionBridge,
  type TraceStateHookResult,
} from './traceSessionBridge';

export type {
  TraceChromeArgs,
  TraceFeatureApi,
  TraceFeatureSessionDeps,
  TraceImageReadyEntry,
  TraceRasterData,
  TraceSessionBridge,
  TraceSessionMutableState,
} from './traceSessionBridge';

async function runTraceWorkerJob(
  deps: {
    readonly doc: ProjectDocument;
    readonly imageNode: ImageNode;
    readonly cacheKey: string;
    readonly rasterCacheRef: { current: Map<string, TraceRasterData> };
    readonly boundaryMm: readonly Vec2Mm[];
    readonly excludePolysMm: readonly (readonly Vec2Mm[])[];
    readonly params: TraceParams;
    readonly bridge: TraceSessionBridge;
  },
  isAlive: () => boolean,
  setTracing: (v: boolean) => void,
  setResult: (r: TraceResult | null) => void,
): Promise<void> {
  const { doc, imageNode, cacheKey, rasterCacheRef, bridge } = deps;
  await bridge.loadFeature();
  if (!isAlive()) return;
  let raster = rasterCacheRef.current.get(cacheKey);
  if (!raster) {
    const extracted = await bridge.extractRaster(imageNode.id);
    if (!extracted || !isAlive()) return;
    raster = extracted;
    rasterCacheRef.current.set(cacheKey, raster);
  }
  const placement = bridge.computePlacement(doc, imageNode, raster.width, raster.height);
  try {
    const out = await bridge.runTraceJob({
      rgba: new Uint8ClampedArray(raster.rgba),
      width: raster.width,
      height: raster.height,
      placement,
      boundaryMm: deps.boundaryMm,
      excludePolysMm: deps.excludePolysMm,
      params: deps.params,
    });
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
  readonly bridge: TraceSessionBridge;
  readonly rasterCacheRef: { current: Map<string, TraceRasterData> };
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
    bridge,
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
    const entry = bridge.getReadyImageEntry(imageNode.id);
    if (!entry) {
      setResult(null);
      setTracing(false);
      return;
    }
    let alive = true;
    setTracing(true);
    const cacheKey = `${imageNode.id}:${String(entry.version)}`;
    void runTraceWorkerJob(
      {
        doc,
        imageNode,
        cacheKey,
        rasterCacheRef,
        boundaryMm,
        excludePolysMm,
        params,
        bridge,
      },
      () => alive,
      setTracing,
      setResult,
    );
    return () => {
      alive = false;
      bridge.cancelTraceJob(imageNode.id, TRACE_IMAGE_JOB_KIND);
    };
  }, [
    open,
    boundaryClosed,
    imageNode,
    boundaryMm,
    excludePolysMm,
    params,
    doc,
    bridge,
    rasterCacheRef,
    setTracing,
    setResult,
  ]);
}

function useTraceState(): TraceStateHookResult {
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
  host: FeatureHostContext,
  bridge: TraceSessionBridge,
  state: TraceStateHookResult,
): void {
  if (!state.sketchId || !state.result || state.result.primitives.length === 0) return;
  const mod = bridge.getLoadedFeature();
  if (!mod) return;
  const committed = mod.applyTraceResult(
    host.document.store,
    state.sketchId,
    state.result,
    {
      putOn: state.params.putOn,
      selectedLayerId: state.targetLayerId ?? undefined,
      allowOverCap: state.allowOverCap,
    },
    host.document.nextId,
  );
  if (committed.exceededCap) {
    host.toast.show('Exceeds 20,000 nodes — confirm Allow anyway or raise Simplify.', 'warn');
    return;
  }
  if (!committed.ok) {
    host.toast.show('No geometry traced inside boundary.', 'warn');
    return;
  }
  mod.saveLastTraceParams(state.params);
  state.setOpen(false);
  state.setSketchId(null);
  state.resetGeometry();
  host.toast.show(`Trace image · ${String(committed.entityCount)} entities added`);
}

function useTraceActions(deps: {
  readonly host: FeatureHostContext;
  readonly bridge: TraceSessionBridge;
  readonly onBeforeOpen: () => void;
  readonly state: TraceStateHookResult;
}) {
  const { host, bridge, onBeforeOpen, state } = deps;

  const cancelTrace = useCallback((): boolean => {
    if (!state.open) return false;
    state.setOpen(false);
    state.setSketchId(null);
    state.resetGeometry();
    return true;
  }, [state]);

  const openTrace = useCallback(() => {
    const curDoc = host.document.getDocument();
    const activeId = curDoc.activeSketchId;
    if (!activeId) {
      host.toast.show('Open a sketch before using Trace image.', 'warn');
      return;
    }
    onBeforeOpen();
    host.document.toolManager.deactivate({ force: 'discard' });
    bridge.clearSelectionOnOpen();
    const loaded = bridge.getLoadedFeature();
    if (!loaded) {
      void bridge
        .loadFeature()
        .then((mod) => {
          state.setParams(mod.loadLastTraceParams());
        })
        .catch(() => undefined);
    }
    const imgs = getImageNodes(curDoc);
    if (imgs.length === 0) {
      host.toast.show('Add an image in Outliner › Images before tracing.', 'warn');
    }
    state.setSketchId(activeId);
    state.setSelectedImageId(imgs[imgs.length - 1]?.id ?? null);
    state.setTargetLayerId(null);
    state.setBoundarySource('draw');
    state.setParams(loaded ? loaded.loadLastTraceParams() : INITIAL_TRACE_PARAMS);
    state.resetGeometry();
    state.setOpen(true);
  }, [bridge, host, onBeforeOpen, state]);

  const applyTrace = useCallback(() => {
    if (!state.open || !state.sketchId) return;
    if (!state.boundaryClosed) {
      if (state.boundaryMm.length >= 3) state.setBoundaryClosed(true);
      return;
    }
    commitTraceToDocument(host, bridge, state);
  }, [bridge, host, state]);

  const onTap = useCallback(
    (event: ToolEvent): boolean => {
      if (!state.open || !state.sketchId) return false;
      if (event.kind === 'hover') {
        state.setHoverMm(bridge.projectToSketch(event.position));
        return false;
      }
      if (event.kind !== 'tap') return false;
      return bridge.handleCanvasTap(state, bridge.projectToSketch(event.position));
    },
    [bridge, state],
  );

  return { cancelTrace, openTrace, applyTrace, onTap };
}

/** Feature-owned Trace image session hook using `FeatureHostContext`. */
export function useTraceSession(deps: TraceFeatureSessionDeps) {
  const { host, doc, onBeforeOpen, bridge } = deps;
  const state = useTraceState();
  const rasterCacheRef = useRef(new Map<string, TraceRasterData>());
  const { cancelTrace, openTrace, applyTrace, onTap } = useTraceActions({
    host,
    bridge,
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
    bridge,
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
    renderChrome: () => buildTraceChromeElement(doc, bridge, state, applyTrace, cancelTrace),
  };
}
