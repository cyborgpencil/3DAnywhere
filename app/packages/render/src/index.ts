export { WORLD_VIEW_FOV_DEG } from './camera/constants';
export { syncThreeCamera, createMatchedThreeCamera } from './camera/syncThreeCamera';
export {
  ADAPTIVE_RESTORE_DELAY_MS,
  createAdaptiveQualityController,
  type AdaptiveQualityController,
  type AdaptiveQualityOptions,
} from './scene/adaptiveQuality';
export {
  INTERACTIVE_WORLD_PIXEL_RATIO,
  MAX_WORLD_PIXEL_RATIO,
  resolveWorldPixelRatio,
} from './scene/worldLook';
export {
  LOW_QUALITY_PIXEL_RATIO,
  REPEAT_LOSS_FALLBACK_THRESHOLD,
  createGpuContextController,
  gpuQualityProfile,
  type GpuContextController,
  type GpuContextSnapshot,
  type GpuContextStatus,
  type GpuQualityMode,
  type GpuQualityProfile,
} from './scene/gpuContextState';
export {
  createRenderBackendController,
  createWorldRenderBackend,
  probeRenderBackendCapabilities,
  readRequestedRenderBackend,
  type RenderBackendCapabilities,
  type RenderBackendController,
  type RenderBackendKind,
  type RenderBackendState,
  type WorldRenderBackendAdapter,
} from './scene/renderBackend';
export {
  createFrameScheduler,
  type FrameScheduler,
  type FrameSchedulerOptions,
  type FrameSchedulerStats,
} from './scene/frameScheduler';
export {
  WorldViewCanvas,
  type WorldCanvasElement,
  type WorldCanvasRenderStats,
  type WorldInteractionEvent,
  type WorldViewCanvasProps,
  type GhostEmphasis,
  type WorldLineSeg,
  type WorldPolyline,
  type WorldPointMark,
  type RenderPlaneFrame,
} from './scene/WorldViewCanvas';
export { formatWorldCanvasLabel, type WorldCanvasA11ySummary } from './scene/worldCanvasA11y';

export {
  createDisplayScene,
  createDisplaySceneLoop,
  createIdentityMat4,
  mat4Equals,
  writeRotationZMat4,
  writeTranslationMat4,
  type DisplayBodyInput,
  type DisplayBodyState,
  type DisplayScene,
  type DisplaySceneApplyStats,
  type DisplaySceneLoop,
  type DisplaySceneLoopOptions,
  type DisplaySceneSyncResult,
} from './scene/displayScene';
export {
  createRetainedSolids,
  type RetainedSolids,
  type RetainedSolidsInput,
  type RetainedSolidsStats,
} from './scene/retainedSolids';
export {
  addWorldSolids,
  BODY_OUTLINE_ORANGE,
  type WorldSolidMesh,
  type WorldSolidMeshData,
  type WorldMeshEdgeGroup,
  type WorldMeshFaceGroup,
  type ModelSelectionRef,
} from './scene/worldSolids';
export {
  addCamOverlay,
  CARVERA_AIR_DIMENSIONS_MM,
  type CamGuideCurveVisual,
  type CamMachineVisual,
  type CamOverlaySpec,
  type CamStockBoxVisual,
  type CamStockMeshVisual,
  type CamToolpathSegment,
  type CamToolpathSegmentKind,
} from './scene/camToolpathLayer';
export {
  createRetainedCamHeightfieldLayer,
  type CamHeightfieldDirtyRect,
  type CamHeightfieldLayerStats,
  type CamHeightfieldVisualInput,
  type RetainedCamHeightfieldLayer,
} from './scene/camHeightfieldLayer';
export {
  addPrintabilityOverlay,
  type PrintabilityOverlayVisual,
} from './scene/printabilityOverlay';
export { type WorldPlanePreview } from './scene/planePreview';
export {
  addArtboards,
  type WorldArtboardBackground,
  type WorldArtboardSpec,
} from './scene/artboardLayer';
export { createRetainedImages, type WorldImageQuad } from './scene/retainedImages';
export {
  createRetainedPoints,
  type RetainedPoints,
  type RetainedPointsStats,
  type WorldScanCloud,
  type WorldScanMesh,
  type WorldScanSectionSlice,
} from './scene/retainedPoints';
export {
  addToolPreviewSolids,
  TOOL_PREVIEW_EDGE_OPACITY,
  TOOL_PREVIEW_EDGE_RENDER_ORDER,
  TOOL_PREVIEW_RENDER_ORDER,
  TOOL_PREVIEW_STYLE,
  type ToolPreviewSpec,
  type ToolPreviewTone,
} from './scene/toolPreviewSolids';
export {
  pickWorldSolid,
  pickWorldSolidStack,
  boxSelectWorldSolids,
  type WorldPickFilters,
  type WorldPickHit,
} from './scene/worldPick';
export {
  circleSelectWorldSolids,
  lassoSelectWorldSolids,
  paintSelectWorldSolids,
} from './scene/worldRegionPick';
export {
  ELEMENT_PICK_TOLERANCE_PX,
  pickSolidElement,
  pickSolidStack,
  SELECT_OTHER_MAX_ENTRIES,
  type SolidElementFilters,
  type SolidElementHit,
  type SolidElementKind,
} from './scene/solidElementPick';
export {
  isSolidPickBvhReady,
  scheduleSolidPickBvh,
  solidPickMetadata,
  tryGetSolidPickIndex,
  type SolidPickMetadata,
} from './scene/solidPickIndex';
export {
  getBvhWorkerStats,
  resetBvhWorkerStats,
  waitForPendingBvhBuilds,
  type BvhWorkerMode,
  type BvhWorkerStats,
} from './scene/bvhWorkerClient';
export { pickGhostLines, type GhostLineHit } from './scene/ghostLinePick';
export { type SelectMode } from './scene/selectionMarksData';
export {
  SELECTION_OUTLINE_COLORS,
  SELECTION_OUTLINE_WIDTH_DESKTOP_PX,
  SELECTION_OUTLINE_WIDTH_INNER_PX,
  resolveSelectionOutlineWidthPx,
  type SelectionOutlineTarget,
} from './scene/selectionOutlinePass';
export {
  GIZMO_AXIS_DIRS,
  GIZMO_COLORS,
  GIZMO_PLANE_SPECS,
  GIZMO_SCREEN_LENGTH_PX,
  computeGizmoDragDelta,
  computeGizmoHandleStartHit,
  computeGizmoRotationDragDeg,
  computeGizmoScaleDrag,
  computeGizmoWorldLength,
  computeSelectionPivot,
  isRotationHandle,
  isScaleHandle,
  projectRayOntoAxis,
  projectRayOntoPlane,
  resolveAngleSnapDeg,
  resolveScaleSnapStep,
  resolveSnapStepMm,
  rotateVec3EulerDeg,
  rotationAxisKey,
  scaleAxisKey,
  snapScalarMm,
  snapScaleFactor,
  type GizmoAxis,
  type GizmoHandleId,
  type GizmoMode,
  type GizmoModifiers,
  type GizmoPlane,
  type GizmoRay,
  type GizmoScreenLayout,
  type GizmoScreenPoint,
  type GizmoSnapMode,
  type MoveGizmoRenderState,
} from './gizmo/moveGizmoPure';
export {
  computeGizmoScreenLayout,
  pickGizmoHandle,
  projectWorldToScreen,
  screenRayAt,
} from './gizmo/moveGizmoMath';
export { pickTransformOriginPoint, type TransformOriginPickResult } from './gizmo/originPick';
export {
  RENDER_FINISH_PROFILES,
  addRenderModeRig,
  applyRenderFinishToSolid,
  computeSphericalLightDir,
  refreshRenderModeTextures,
  renderLookSignature,
  renderRigSignature,
  resolveRenderFinishProfile,
  type RenderAabb,
  type RenderFinishProfile,
} from './scene/renderModeLook';
export { captureActiveWorldSnapshot } from './scene/worldCanvasMount';
export { paintRenderModeHeightfieldCells } from './scene/camHeightfieldRenderShading';
export {
  computeBlueprintBounds,
  computeBlueprintFit,
  disposeBlueprintLineDrawing,
  drawBlueprintLineDrawing,
  type BlueprintBounds,
  type BlueprintDrawingView,
  type BlueprintFit,
  type BlueprintLineDrawingInput,
} from './scene/blueprintLineDrawing';
