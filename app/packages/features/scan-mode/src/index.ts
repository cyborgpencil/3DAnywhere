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
