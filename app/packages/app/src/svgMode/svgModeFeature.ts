export {
  DEFAULT_TRACE_PARAMS,
  TRACE_IMAGE_JOB_KIND,
  TRACE_MAX_NODES,
  TraceOverlay,
  TracePanel,
  applyTracePreset,
  applyTraceResult,
  buildSvgModeRailActions,
  createTraceImageJobRunner,
  formatTraceSubtitle,
  loadLastTraceParams,
  saveLastTraceParams,
  type SvgModeRailHandlers,
  type TraceBoundarySource,
  type TraceLayerTarget,
  type TraceParams,
  type TracePresetId,
  type TraceResult,
  type TraceWorkerInput,
} from '../../../features/svg-mode/src/index';
export { summarizeSketchRegions } from '../../../features/svg-outputs/src/index';
export {
  computeTraceImagePlacement,
  extractImagePixels,
  type ExtractedRaster,
} from './extractImagePixels';
export { ensureTraceWorkerRegistered, handleTraceCanvasTap } from './traceSessionHelpers';
