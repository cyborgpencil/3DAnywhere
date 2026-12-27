export { SCAN_MODE_COMMAND_ENTRIES } from './manifest';
export {
  buildScanModeRailActions,
  type ScanModeRailHandlers,
  type ScanToolId,
} from './scanModeTools';
export {
  buildPointCloudData,
  buildSampleScanPly,
  computeScanBounds,
  parseAndAutoSimplifyScan,
  parseScanBytes,
  resolveScanScaleMm,
  scalePointCloudData,
} from './scanParsers';
export {
  DECIMATE_PRESET_RATIO,
  compactIndexedMesh,
  measureMeshDeviationMm,
  simplifyScanMesh,
  type ScanDecimatePreset,
  type ScanDeviationReport,
  type ScanSimplifyResult,
} from './scanMeshopt';
export {
  applySelectionOp,
  buildTriangleAdjacency,
  computeTriangleMeta,
  findConnectedComponents,
  growSelection,
  invertSelection,
  selectByBrushSphere,
  selectByScreenLasso,
  selectConnectedComponent,
  selectTapToGrow,
  shrinkSelection,
  type ScanConnectedComponent,
  type ScanSelectionOp,
} from './scanRegionSelect';
export {
  clipMeshByPlane,
  deleteSelectedTriangles,
  detectFloatingFragments,
  removeFloatingFragments,
  type ScanClipResult,
  type ScanDeleteResult,
  type ScanFragmentDetection,
  type ScanFragmentMarker,
  type ScanRemoveFragmentsResult,
} from './scanCleanupOps';
export {
  analyzeScanMesh,
  fillScanMeshHoles,
  fixScanMeshNormals,
  taubinSmoothMesh,
  type ScanFixNormalsResult,
  type ScanHoleFillResult,
  type ScanHoleLoop,
  type ScanMeshDiagnostics,
} from './scanMeshRepair';
export type {
  ScanCleanupChromeProps,
  ScanCleanupOverlayMarker,
  ScanCleanupUiState,
  ScanPlaneClipState,
  ScanSelectToolMode,
} from './scanCleanupTypes';
export { computeMeshVertexNormals, looksLikeStlBytes, parseStlScanMesh } from './scanStlParser';
export { cropPointCloud, removeOutliers } from './scanOps';
export { decimateMesh, isotropicRemesh, voxelDecimatePoints } from './scanDecimate';
export { estimatePointNormals, reconstructSurface } from './scanReconstruct';
export {
  buildSliceSketchCommands,
  buildUpdateLinkedSliceSketchCommands,
  computeMultiScanSectionSlice,
  computeSectionSlice,
  resolveSliceFrame,
} from './scanSlice';
export {
  IDENTITY_SCAN_TRANSFORM,
  buildDatumPlaneNodeCommand,
  composeScanTransformMatrix,
  computeAlignToViewTransform,
  computePcaAutoOrientTransform,
  decomposeRigidTransformMatrix,
  fitPlaneFromPoints,
  inverseTransformPointByScan,
  solveDatum321Alignment,
  transformPointByScan,
  transformPositionsByScan,
  type Datum321Result,
  type Datum321Spec,
  type DatumAxisName,
  type DatumFrame3D,
  type DatumPrimarySpec,
  type DatumSecondarySpec,
  type DatumTertiarySpec,
  type LockedDofState,
} from './scanAlignment';
export {
  applyCaliperCalibrationToCloud,
  computeCaliperScaleFactor,
  measureAngle3D,
  measureCircleFrom3Points,
  measureDistance3D,
  measurePointToScanGap,
  measureScanGap,
  pickScanSurfacePoint,
  type PinnedScanMeasurement,
  type ScanAngleMeasurement,
  type ScanCircleMeasurement,
  type ScanDistanceMeasurement,
  type ScanGapMeasurement,
  type ScanMeasureToolKind,
  type ScanSurfacePick,
} from './scanMeasure';
export {
  SCAN_COMPUTE_JOB_KIND,
  createScanJobRunner,
  runScanComputeJob,
  scanComputeEngine,
  type ScanJobRunner,
} from './scanEngineJob';
export {
  decodeScanBinary,
  encodeScanBinary,
  type ScanComputeEngine,
  type ScanCropResult,
  type ScanMeshData,
  type ScanOutlierResult,
  type ScanParseResult,
  type ScanPointCloudData,
  type ScanReconstructOptions,
  type ScanSliceOptions,
  type ScanSliceResult,
  type ScanWorkerDeviation,
  type ScanWorkerHoleInfo,
  type ScanWorkerJobInput,
  type ScanWorkerJobOutput,
  type ScanWorkerRepairReport,
} from './scanTypes';
export {
  ScanImportPanel,
  type ScanImportFileEntry,
  type ScanImportPanelProps,
} from './ui/ScanImportPanel';
export { ScanLayersPanel, type ScanLayersPanelProps } from './ui/ScanLayersPanel';
export { ScanSelectPanel, type ScanSelectPanelProps } from './ui/ScanSelectPanel';
export { ScanCropCleanPanel, type ScanCropCleanPanelProps } from './ui/ScanCropCleanPanel';
export { ScanRepairPanel, type ScanRepairPanelProps } from './ui/ScanRepairPanel';
export { ScanDecimatePanel, type ScanDecimatePanelProps } from './ui/ScanDecimatePanel';
export { ScanReconstructPanel, type ScanReconstructPanelProps } from './ui/ScanReconstructPanel';
export { ScanSlicePanel, type ScanSlicePanelProps } from './ui/ScanSlicePanel';
export {
  ScanAlignPanel,
  type ScanAlignPanelProps,
  type ScanAlignTab,
  type ScanDatumPickTarget,
} from './ui/ScanAlignPanel';
export { ScanMeasurePanel, type ScanMeasurePanelProps } from './ui/ScanMeasurePanel';
export {
  buildScanMeshBvh,
  buildSnapped3DSketchCommands,
  evaluatePointsDistanceToMesh,
  snapPointToMeshBvh,
  snapPointToScanMesh,
  snapStrokeToScanMesh,
  type ScanMeshBvhHandle,
} from './scanSketch3dSnap';
export {
  evaluateSurfaceGridPoint,
  fitOrganicSurfacePatch,
  projectWorldPointToSurfaceUv,
} from './scanSurfaceFit';
export {
  checkPolygonSelfIntersection2D,
  extractBoundaryLoops3D,
  moveSurfaceBoundaryPoint,
  smoothBoundaryLoopOnSurface,
  trimSurfaceByLoop3D,
  trimSurfaceByPlane,
} from './scanSurfaceTrim';
export { offsetAndThickenSurface } from './scanSurfaceThicken';
export type {
  Scan3DSketchFitResult,
  Scan3DSketchPoint,
  Scan3DSketchSnapOptions,
  Scan3DSnapMode,
  ScanFittedSurfaceResult,
  ScanSketch3dChromeProps,
  ScanSurfaceChromeProps,
  ScanSurfaceControlGrid,
  ScanSurfaceFitInput,
  ScanSurfaceKeepSide,
  ScanSurfaceOverlayPin,
  ScanSurfaceRecord,
  ScanSurfaceTab,
  ScanSurfaceTrimMode,
  ScanSurfaceTrimOptions,
  ScanSurfaceTrimPlaneAxis,
  ScanSurfaceTrimResult,
  ScanThickenDirection,
  ScanThickenOptions,
  ScanThickenResult,
} from './scanSurfaceTypes';
export { ScanSketch3dPanel } from './ui/ScanSketch3dPanel';
export { ScanSurfacePanel } from './ui/ScanSurfacePanel';
export {
  buildRegistrationRecordCommand,
  refineRegistrationIcp,
  solveKabschRigidTransform,
  type IcpRefineOptions,
  type IcpRegistrationResult,
  type KabschRegistrationResult,
  type ScanPointPair,
} from './scanRegistration';
export {
  buildPrimitiveCircleCommands,
  buildPrimitiveCylinderCommands,
  buildPrimitivePlaneCommands,
  fitPrimitiveCircle,
  fitPrimitiveCylinder,
  fitPrimitivePlane,
  type FittedCirclePrimitive,
  type FittedCylinderPrimitive,
  type FittedPlanePrimitive,
  type FittedPrimitive,
  type PrimitiveFitOptions,
} from './scanPrimitives';
export {
  buildFittedSketchCommands,
  fitSectionContoursToPrimitives,
  type Fitted2DSketchResult,
  type FittedCurveSegment,
  type SketchFitOptions,
} from './scanSketchFit';
export {
  CLEARANCE_PRESETS,
  buildSketchClearanceOffsetCommands,
  computeClearanceOffset,
  extractClosedLoopsFromSketch,
  type ClearanceOffsetOptions,
  type ClearanceOffsetResult,
  type ClearancePresetId,
} from './scanClearanceOffset';
export {
  ScanRegisterPanel,
  type RegisterPickMode,
  type ScanRegisterPanelProps,
} from './ui/ScanRegisterPanel';
export {
  ScanPrimitivesPanel,
  type ScanPrimitiveKind,
  type ScanPrimitivesPanelProps,
} from './ui/ScanPrimitivesPanel';
export { ScanSketchFitPanel, type ScanSketchFitPanelProps } from './ui/ScanSketchFitPanel';
export {
  HOLE_METRIC_CLEARANCE_MM,
  buildMountingBossCommands,
  buildMountingHoleCommands,
  buildMountingSlotCommands,
  buildScanBridgeCommands,
  buildScanExtrudeCommands,
  buildScanFilletCommands,
  buildScanLoftCommands,
  buildScanRevolveCommands,
  collectClosedProjectSketches,
  collectExactScanBridgePoints,
  collectFittedMountReferences,
  collectSolidTargetChoices,
  validateSafeFilletResult,
  type PlaneFrameResolver,
} from './scanSolidCommands';
export {
  applyScanTransformToPositions,
  applySolidMovesToPositions,
  buildClosedCutterFromOpenMesh,
  classifyBooleanRoute,
  inspectTriangleMeshWatertight,
  offsetWatertightMeshOutward,
  weldTriangleMesh,
  type MeshWatertightReport,
  type OffsetMeshResult,
  type WeldedTriangleMesh,
} from './scanHybridBoolean';
export type {
  HybridBooleanBodyKind,
  HybridBooleanBodyRef,
  HybridBooleanExecutionRequest,
  HybridBooleanExecutionResult,
  HybridBooleanOp,
  HybridBooleanRoute,
  ScanBuildKind,
  ScanClosedSketchChoice,
  ScanExactBridgePointChoice,
  ScanHybridBooleanChromeProps,
  ScanJoinKind,
  ScanMountReferenceChoice,
  ScanSolidTab,
  ScanSolidsChromeProps,
  ScanSolidsOverlayPayload,
  ScanTargetSolidChoice,
} from './scanSolidTypes';
export { ScanSolidsPanel } from './ui/ScanSolidsPanel';
export { ScanHybridBooleanPanel } from './ui/ScanHybridBooleanPanel';
export {
  computeDeviationHeatmap,
  isPointInsideClosedBvh,
  prepareWeldedAnalysisMesh,
  probeDeviationAtPoint,
  signedDistanceToWeldedTarget,
} from './scanDeviation';
export { computeClearanceAndInterference, computeWallThicknessHeatmap } from './scanClearanceCheck';
export type {
  ScanAnalysisChromeProps,
  ScanAnalysisOverlayState,
  ScanAnalysisPin,
  ScanAnalysisSourceItem,
  ScanAnalysisTab,
  ScanClearanceOptions,
  ScanClearanceResult,
  ScanDeviationOptions,
  ScanDeviationResult,
  ScanHeatmapPalette,
  ScanLegendStop,
  ScanSectionCutSpec,
  ScanWallThicknessOptions,
  ScanWallThicknessResult,
} from './scanAnalysisTypes';
export { ScanAnalysisPanel } from './ui/ScanAnalysisPanel';
export {
  buildHistoryParamEditCommand,
  collectLinkedReHistory,
  runSafeHistoryRebuild,
  validateFinishedPartBodies,
} from './scanSolidValidation';
export type {
  ScanExportFormat,
  ScanExportOptions,
  ScanExportResolution,
  ScanExportUnits,
  ScanHistoryEntry,
  ScanHistoryEntrySource,
  ScanPartBodyKind,
  ScanPartCheckSource,
  ScanPartValidationReport,
  ScanStepExportKind,
  ScanValidateChromeProps,
  ScanValidateExportTab,
  ScanValidationChecklistSummary,
  ScanValidationIssue,
  ScanValidationIssueKind,
  ScanValidationOverlayState,
} from './scanValidationTypes';
export { ScanValidateExportPanel } from './ui/ScanValidateExportPanel';
export {
  defeatureSelectedRegion,
  expandSelectionRings,
  smoothOpenBoundaryWithAnchors,
  suggestBoundaryCornerAnchors,
} from './scanDefeature';
export { concatAlignedScans, defaultVoxelSizeForPreset, voxelRemeshScans } from './scanMergeRemesh';
export { mergeSegmentRegions, segmentMeshRegions, splitSegmentRegion } from './scanSegment';
export type {
  ScanBoundaryAnchorPin,
  ScanBoundarySmoothResult,
  ScanDefeatureExpandRings,
  ScanDefeatureResult,
  ScanMergeLayerInput,
  ScanMergeLayerSummary,
  ScanMergeMode,
  ScanMergePreset,
  ScanMergeResult,
  ScanMeshOpsChromeProps,
  ScanMeshOpsOverlayState,
  ScanMeshOpsTab,
  ScanSegmentKind,
  ScanSegmentRegion,
  ScanSegmentationResult,
} from './scanMeshOpsTypes';
export { ScanMeshOpsPanel } from './ui/ScanMeshOpsPanel';
export {
  adjustSymmetryPlane,
  buildMirroredOverlayMesh,
  buildSymmetryDatumPlaneCommands,
  evaluateSymmetryPlane,
  optimizeSymmetryPlane,
  reflectPointAcrossPlane,
  seedSymmetryPlane,
  type SymmetryEvalOptions,
  type SymmetryPlaneResult,
  type SymmetryPlaneSpec,
  type SymmetrySeedMode,
} from './scanSymmetry';
export {
  buildGlobalAlignCommands,
  runGlobalMultiScanAlignment,
  type GlobalAlignOptions,
  type GlobalAlignPairEdge,
  type GlobalAlignResult,
  type GlobalAlignScanEntry,
} from './scanGlobalAlign';
export {
  buildMultiSectionSketchCommands,
  computeParallelSections,
  computeRadialSections,
  computeSilhouetteOutline,
  computeStackedSections,
  type MultiSectionResult,
  type MultiSectionScanEntry,
  type MultiSectionSliceItem,
  type ScanSectionSeriesMode,
} from './scanMultiSection';
export {
  buildPrimitiveConeCommands,
  buildPrimitiveSphereCommands,
  buildPrimitiveTorusCommands,
  fitPrimitiveCone,
  fitPrimitiveSphere,
  fitPrimitiveTorus,
  type ExtendedFittedPrimitive,
  type ExtendedScanPrimitiveKind,
  type FittedConePrimitive,
  type FittedSpherePrimitive,
  type FittedTorusPrimitive,
} from './scanExtendedPrimitives';
export {
  applyPrimitiveConstraint,
  buildConstrainedPrimitiveUpdateCommands,
  evaluatePrimitiveRms,
  type FittedPrimitiveEntry,
  type PrimitiveConstraintKind,
  type PrimitiveConstraintResult,
} from './scanPrimitiveConstraints';
export {
  applyQuadSymmetry,
  createQuadPatchFrom4Points,
  evaluateCatmullClarkSurface,
  extrudeQuadEdge,
  moveQuadVertex,
  seedQuadPatchOnScan,
  toggleQuadEdgeCrease,
  type QuadControlCage,
  type QuadControlEdge,
  type QuadControlFace,
  type QuadControlVertex,
  type QuadSurfaceEvalResult,
  type QuadSymmetryAxis,
} from './scanQuadFreeform';
export {
  AUTO_SURFACE_DENSITY_PRESETS,
  quadCageFromSurfaceGrid,
  runAutoSurfaceFit,
  type AutoSurfaceDensity,
  type AutoSurfaceInput,
  type AutoSurfaceResult,
} from './scanAutoSurface';
export {
  blendTwoSurfaces,
  extendSurfaceEdge,
  fillBoundaryCurveLoop,
  type SurfaceBlendResult,
  type SurfaceContinuity,
  type SurfaceExtendEdge,
  type SurfaceExtendResult,
  type SurfaceFillResult,
} from './scanSurfaceOps';
export * from './p1PartsExports';
