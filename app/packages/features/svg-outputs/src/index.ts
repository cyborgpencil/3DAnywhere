export type {
  CncPlan,
  CncStockBounds,
  CncTabSpan,
  CncToolGroup,
  CncToolpathOperation,
  GcodePostConfig,
  GcodeWriteResult,
  MachineExportPlan,
  MachineOutputResult,
  MachinePathSegment,
  PlannedCutPath,
  TravelMove,
} from './types';
export {
  CNC_FLATTEN_TOLERANCE_MM,
  buildCncTabs,
  computeDepthPasses,
  orientLoop,
  signedAreaMm2,
} from './cncGeometry';
export { planCncToolpaths } from './cncToolpaths';
export { fmtNc, generateCncGcode } from './cncGcode';
export {
  DEFAULT_CHORD_TOLERANCE_MM,
  evaluateCubicBezier,
  flattenArcMm,
  flattenCircleMm,
  flattenCubicBezier,
  flattenSplineControlPoints,
} from './splineFlatten';
export { KERF_ARC_TOLERANCE_MM, applyLaserKerfToPaths, clampLaserKerfMm } from './kerfOffset';
export {
  DRAG_KNIFE_FLATTEN_TOLERANCE_MM,
  DRAG_KNIFE_SWIVEL_MAX_STEP_DEG,
  applyDragKnifeToPath,
  applyDragKnifeToPaths,
  applyDragKnifeToPolyline,
  clampKnifeOffsetMm,
  clampKnifeSwivelDeg,
} from './dragKnife';
export {
  DXF_MAX_LAYER_NAME_LEN,
  buildDxfLayerEntries,
  computeArcBulge,
  dxfLayerColorForIntent,
  fmtDxf,
  formatDxfDocument,
  generateMachineDxf,
  sanitizeDxfLayerName,
  type DxfLayerEntry,
} from './dxfWriter';
export {
  HPGL_UNITS_PER_MM,
  formatHpglPaths,
  generateDragKnifeHpgl,
  generateMachineOutput,
  mmToHpglUnit,
} from './hpglWriter';
export { planMachineExport } from './sketchPaths';
export { GCODE_POSTS } from './gcodePosts';
export { generateMachineGcode, scaleLaserPower } from './gcodeWriter';
export { ExportMachineDialog, type ExportMachineDialogProps } from './ExportMachineDialog';
export { ExportMachineOverlay, type ExportMachineOverlayProps } from './ExportMachineOverlay';
export {
  countPickedRegionsAndHoles,
  formatLeftOutItems,
  formatLeftOutLine,
  formatSvgExtrudeSubtitle,
  summarizeSketchRegions,
  toggleRegionId,
  type SvgExtrudeRegionSummary,
} from './extrudeRegions';
export {
  HATCH_DEFAULT_ANGLE_DEG,
  HATCH_DEFAULT_SPACING_MM,
  HATCH_FLATTEN_TOLERANCE_MM,
  HATCH_MAX_SEGMENTS,
  HATCH_MIN_SPACING_MM,
  HATCH_NEW_LAYER_COLOR,
  HATCH_NEW_LAYER_NAME,
  type HatchGenerationResult,
  type HatchLayerTarget,
  type HatchOptions,
  type HatchOutlineMode,
  type HatchSegmentMm,
} from './hatchTypes';
export {
  clampHatchSpacingMm,
  clipScanlinesForAngle,
  flattenProfileRingMm,
  formatHatchSubtitle,
  generateHatchForRegions,
  resolveRegionOutlineLayer,
} from './hatchMath';
export {
  applyHatchFill,
  buildHatchApplyCommands,
  collectRemovableOutlineEntityIds,
  type HatchBuildResult,
} from './hatchCommands';
export { HatchPanel, type HatchPanelProps } from './HatchPanel';
export { HatchOverlay, type HatchOverlayProps } from './HatchOverlay';
export {
  STROKE_DEFAULT_WIDTH_MM,
  STROKE_FLATTEN_TOLERANCE_MM,
  STROKE_JOIN_TOLERANCE_MM,
  STROKE_MAX_SEGMENTS,
  STROKE_MIN_WIDTH_MM,
  STROKE_MITER_LIMIT,
  STROKE_NEW_LAYER_COLOR,
  STROKE_NEW_LAYER_NAME,
  type SketchPathChain,
  type StrokeCapStyle,
  type StrokeJoinStyle,
  type StrokeLayerTarget,
  type StrokeOriginalMode,
  type StrokeOutlineChainResult,
  type StrokeOutlineGenerationResult,
  type StrokeOutlineOptions,
} from './strokeOutlineTypes';
export {
  extractSketchChains,
  findChainAtPoint,
  formatStrokeOutlineSubtitle,
} from './strokeOutlineChains';
export { clampStrokeWidthMm, generateStrokeOutlines } from './strokeOutlineMath';
export {
  applyStrokeToOutline,
  buildStrokeOutlineApplyCommands,
  collectRemovableChainEntityIds,
  type StrokeOutlineBuildResult,
} from './strokeOutlineCommands';
export { StrokeOutlinePanel, type StrokeOutlinePanelProps } from './StrokeOutlinePanel';
export { StrokeOutlineOverlay, type StrokeOutlineOverlayProps } from './StrokeOutlineOverlay';
export {
  COMBINE_FLATTEN_TOLERANCE_MM,
  COMBINE_MAX_SEGMENTS,
  COMBINE_NEW_LAYER_COLOR,
  COMBINE_NEW_LAYER_NAME,
  type CombineLayerTarget,
  type CombineOperation,
  type CombineOriginalMode,
  type CombineRegionsOptions,
  type CombineRegionsResult,
} from './combineRegionsTypes';
export {
  combineProfileRegions,
  computeRegionBadgeAnchorMm,
  formatCombineRegionsSubtitle,
  regionToPathsD,
} from './combineRegionsMath';
export {
  applyCombineRegions,
  buildCombineRegionsApplyCommands,
  type CombineRegionsBuildResult,
} from './combineRegionsCommands';
export { CombineRegionsPanel, type CombineRegionsPanelProps } from './CombineRegionsPanel';
export { CombineRegionsOverlay, type CombineRegionsOverlayProps } from './CombineRegionsOverlay';
export {
  OFFSET_DEFAULT_DISTANCE_MM,
  OFFSET_FLATTEN_TOLERANCE_MM,
  OFFSET_MAX_DISTANCE_MM,
  OFFSET_MAX_SEGMENTS,
  OFFSET_MIN_DISTANCE_MM,
  OFFSET_MITER_LIMIT,
  OFFSET_NEW_LAYER_COLOR,
  OFFSET_NEW_LAYER_NAME,
  type OffsetCorners,
  type OffsetGenerationResult,
  type OffsetLayerTarget,
  type OffsetOptions,
  type OffsetOriginalMode,
  type OffsetSide,
} from './offsetTypes';
export { clampOffsetDistanceMm, formatOffsetSubtitle, offsetProfileRegions } from './offsetMath';
export {
  applyOffsetRegions,
  buildOffsetApplyCommands,
  type OffsetBuildResult,
} from './offsetCommands';
export { OffsetPanel, type OffsetPanelProps } from './OffsetPanel';
export { OffsetOverlay, type OffsetOverlayProps } from './OffsetOverlay';
export {
  CNC_SIM_DEFAULT_CUT_FEED_MM_PER_MIN,
  CNC_SIM_RAPID_FEED_MM_PER_MIN,
  CNC_SIM_TOOL_CHANGE_SEC,
  parseGcode,
  type GcodeMove,
  type GcodePoint3Mm,
  type GcodeToolNumber,
  type ParsedGcode,
} from './gcodeReader';
export {
  CNC_SIM_COLLISION_EPS_MM,
  CNC_SIM_MAX_CELLS,
  CNC_SIM_MIN_CELL_MM,
  collidesToolPoint,
  computeSimCellSizeMm,
  createSimHeightfield,
  findRapidCollision,
  measureHeightfield,
  renderHeightfieldToRgba,
  resetSimHeightfield,
  stampCutSegment,
  stampToolPoint,
  toolProfileOffsetMm,
  toolRadiusMm,
  type SimHeightfield,
} from './cncSimHeightfield';
export {
  CNC_SIM_BELOW_BOTTOM_EPS_MM,
  CNC_SIM_CHUNK_SIZE,
  CNC_SIM_MAX_LISTED_FLAGS,
  CNC_SIM_MAX_MOVES,
  DEFAULT_CNC_DEPTH_WARNING_SLACK_MM,
  analyzeCncGcode,
  analyzeCncGcodeAsync,
  buildSimTimeline,
  createSimPlaybackEngine,
  formatCutTimeLabel,
  formatMmSs,
  type AnalyzeCncGcodeAsyncOptions,
  type CncSimState,
  type CncSimulationAnalysis,
  type SimFlagKind,
  type SimFlagSeverity,
  type SimPlaybackEngine,
  type SimRunFlag,
  type SimTimelineMove,
} from './cncSimulation';
export {
  createCncSimJobRunner,
  type CncSimJobRunner,
  type CncSimJobRunnerOptions,
  type CncSimWorkerRequest,
  type CncSimWorkerResponse,
} from './cncSimulationJob';
export {
  CNC_SIM_START_ERROR,
  useCncSimulation,
  type SimShowMode,
  type SimSpeed,
  type UseCncSimulationResult,
} from './useCncSimulation';
export { CncSimulationCanvas, type CncSimulationCanvasProps } from './CncSimulationCanvas';
export { CncSimulationPanel, type CncSimulationPanelProps } from './CncSimulationPanel';
export { CncSimulationPlayer, type CncSimulationPlayerProps } from './CncSimulationPlayer';
export { CncSimulationWorkspace, type CncSimulationWorkspaceProps } from './CncSimulationWorkspace';
