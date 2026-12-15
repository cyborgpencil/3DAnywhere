import { type ReactElement } from 'react';
import {
  getImageNodes,
  getSketchNode,
  type FeatureHostContext,
  type ImageNode,
  type NodeId,
  type Point2D,
  type ProjectDocument,
  type SketchNode,
  type Vec2Mm,
} from '@3da/core';
import type * as SvgModeApi from './index';
import type { TraceBoundarySource } from './trace/TracePanel';
import type {
  TraceLayerTarget,
  TraceParams,
  TracePresetId,
  TraceResult,
  TraceWorkerInput,
} from './trace/traceTypes';

export const TRACE_IMAGE_JOB_KIND = 'svg-mode.trace-image';

export const INITIAL_TRACE_PARAMS: TraceParams = {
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

export type TraceRasterData = {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8ClampedArray;
};

export type TraceFeatureApi = Pick<
  typeof SvgModeApi,
  | 'applyTracePreset'
  | 'applyTraceResult'
  | 'createTraceImageJobRunner'
  | 'loadLastTraceParams'
  | 'saveLastTraceParams'
>;

export type TraceChromeArgs = {
  readonly doc: ProjectDocument;
  readonly sketch: SketchNode;
  readonly images: readonly ImageNode[];
  readonly selectedImageId: NodeId | null;
  readonly targetLayerId: NodeId | null;
  readonly boundarySource: TraceBoundarySource;
  readonly boundaryMm: readonly Vec2Mm[];
  readonly boundaryClosed: boolean;
  readonly excludePolysMm: readonly (readonly Vec2Mm[])[];
  readonly activeExcludeMm: readonly Vec2Mm[];
  readonly drawingExclude: boolean;
  readonly hoverMm: Vec2Mm | null;
  readonly params: TraceParams;
  readonly result: TraceResult | null;
  readonly tracing: boolean;
  readonly allowOverCap: boolean;
  readonly onSelectImage: (imageId: NodeId) => void;
  readonly onSelectTargetLayer: (layerId: NodeId, putOn: TraceLayerTarget) => void;
  readonly onChangeBoundarySource: (source: TraceBoundarySource) => void;
  readonly onClearBoundary: () => void;
  readonly onToggleDrawExclude: () => void;
  readonly onClearExcludes: () => void;
  readonly onSelectPreset: (preset: Exclude<TracePresetId, 'custom'>) => void;
  readonly onUpdateParams: (patch: Partial<TraceParams>) => void;
  readonly onConfirmOverCap: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

export type TraceImageReadyEntry = {
  readonly status: 'ready';
  readonly version: number;
};

export type TraceSessionMutableState = {
  readonly open: boolean;
  readonly sketchId: NodeId | null;
  readonly selectedImageId: NodeId | null;
  readonly boundarySource: TraceBoundarySource;
  readonly boundaryMm: Vec2Mm[];
  readonly boundaryClosed: boolean;
  readonly excludePolysMm: Vec2Mm[][];
  readonly activeExcludeMm: Vec2Mm[];
  readonly drawingExclude: boolean;
  readonly setBoundaryMm: (v: Vec2Mm[] | ((cur: Vec2Mm[]) => Vec2Mm[])) => void;
  readonly setBoundaryClosed: (v: boolean) => void;
  readonly setExcludePolysMm: (v: Vec2Mm[][] | ((cur: Vec2Mm[][]) => Vec2Mm[][])) => void;
  readonly setActiveExcludeMm: (v: Vec2Mm[] | ((cur: Vec2Mm[]) => Vec2Mm[])) => void;
  readonly setDrawingExclude: (v: boolean | ((cur: boolean) => boolean)) => void;
};

export type TraceSessionBridge = {
  readonly loadFeature: () => Promise<TraceFeatureApi>;
  readonly getLoadedFeature: () => TraceFeatureApi | null;
  readonly getReadyImageEntry: (imageId: NodeId) => TraceImageReadyEntry | undefined;
  readonly extractRaster: (imageId: NodeId) => Promise<TraceRasterData | null>;
  readonly computePlacement: (
    doc: ProjectDocument,
    imageNode: ImageNode,
    width: number,
    height: number,
  ) => TraceWorkerInput['placement'];
  readonly runTraceJob: (input: TraceWorkerInput) => Promise<TraceResult>;
  readonly cancelTraceJob: (imageId: NodeId, kind: string) => void;
  readonly clearSelectionOnOpen: () => void;
  readonly projectToSketch: (pos: Point2D) => Vec2Mm;
  readonly handleCanvasTap: (state: TraceSessionMutableState, pointMm: Vec2Mm) => boolean;
  readonly renderChrome: (args: TraceChromeArgs) => ReactElement;
};

export type TraceFeatureSessionDeps = {
  readonly host: FeatureHostContext;
  readonly doc: ProjectDocument;
  readonly onBeforeOpen: () => void;
  readonly bridge: TraceSessionBridge;
};

export type TraceStateHookResult = TraceSessionMutableState & {
  readonly targetLayerId: NodeId | null;
  readonly hoverMm: Vec2Mm | null;
  readonly params: TraceParams;
  readonly result: TraceResult | null;
  readonly tracing: boolean;
  readonly allowOverCap: boolean;
  readonly setOpen: (v: boolean) => void;
  readonly setSketchId: (v: NodeId | null) => void;
  readonly setSelectedImageId: (v: NodeId | null) => void;
  readonly setTargetLayerId: (v: NodeId | null) => void;
  readonly setBoundarySource: (v: TraceBoundarySource) => void;
  readonly setHoverMm: (v: Vec2Mm | null) => void;
  readonly setParams: (v: TraceParams | ((cur: TraceParams) => TraceParams)) => void;
  readonly setResult: (v: TraceResult | null) => void;
  readonly setTracing: (v: boolean) => void;
  readonly setAllowOverCap: (v: boolean) => void;
  readonly resetGeometry: () => void;
};

export function buildTraceChromeElement(
  doc: ProjectDocument,
  bridge: TraceSessionBridge,
  state: TraceStateHookResult,
  applyTrace: () => void,
  cancelTrace: () => boolean,
): ReactElement | null {
  const sketch = state.open && state.sketchId ? getSketchNode(doc, state.sketchId) : null;
  if (!state.open || !sketch) return null;
  return bridge.renderChrome({
    doc,
    sketch,
    images: getImageNodes(doc),
    selectedImageId: state.selectedImageId,
    targetLayerId: state.targetLayerId,
    boundarySource: state.boundarySource,
    boundaryMm: state.boundaryMm,
    boundaryClosed: state.boundaryClosed,
    excludePolysMm: state.excludePolysMm,
    activeExcludeMm: state.activeExcludeMm,
    drawingExclude: state.drawingExclude,
    hoverMm: state.hoverMm,
    params: state.params,
    result: state.result,
    tracing: state.tracing,
    allowOverCap: state.allowOverCap,
    onSelectImage: state.setSelectedImageId,
    onSelectTargetLayer: (layerId, putOn: TraceLayerTarget) => {
      state.setTargetLayerId(layerId);
      state.setParams((p) => ({ ...p, putOn }));
    },
    onChangeBoundarySource: (src) => {
      state.setBoundarySource(src);
      state.resetGeometry();
    },
    onClearBoundary: state.resetGeometry,
    onToggleDrawExclude: () => {
      state.setDrawingExclude((v) => !v);
      state.setActiveExcludeMm([]);
    },
    onClearExcludes: () => {
      state.setExcludePolysMm([]);
      state.setActiveExcludeMm([]);
      state.setDrawingExclude(false);
    },
    onSelectPreset: (preset: Exclude<TracePresetId, 'custom'>) => {
      state.setAllowOverCap(false);
      const mod = bridge.getLoadedFeature();
      if (mod) state.setParams((p) => mod.applyTracePreset(p, preset));
    },
    onUpdateParams: (patch) => {
      state.setAllowOverCap(false);
      state.setParams((p) => ({ ...p, ...patch, preset: 'custom' }));
    },
    onConfirmOverCap: () => {
      state.setAllowOverCap(true);
    },
    onApply: applyTrace,
    onCancel: cancelTrace,
  });
}
