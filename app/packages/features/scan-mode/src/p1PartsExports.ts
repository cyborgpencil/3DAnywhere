export {
  applyVariableOffsetRelief,
  type ScanReliefZone,
  type ScanVariableOffsetDirection,
  type ScanVariableOffsetOptions,
  type ScanVariableOffsetResult,
} from './scanVariableOffset';
export {
  buildScan3DSweepMesh,
  buildScanPipeMesh,
  buildScanSweepCommands,
  collectScanPathChoices,
  computeRmfFrames,
  extractFirstClosedProfile2D,
  type RmfFrame,
  type ScanPathChoice,
  type ScanPipeResult,
} from './scanSweepPipe';
export {
  buildMeshShell,
  buildScanShellCommands,
  buildScanSplitCommands,
  splitMeshByPlaneWithCap,
  type MeshSplitHalfResult,
  type MeshSplitResult,
  type ShellOpenFacesMode,
} from './scanShellSplit';
export {
  buildCircularPatternMeshes,
  buildLinearPatternMeshes,
  buildScanCircularPatternCommands,
  buildScanLinearPatternCommands,
  buildScanMirrorCommands,
  collectMirrorPlaneChoices,
  collectPatternAxisChoices,
  mirrorMeshAcrossPlane,
  type PatternMeshResult,
  type ScanAxisChoice,
  type ScanPlaneChoice,
} from './scanMirrorPattern';
export {
  computeCurvatureHeatmap,
  computeDraftAnalysis,
  computePrintOverhangAnalysis,
  computeUndercutAnalysis,
  computeZebraQualityMetrics,
  type ScanCurvatureMode,
  type ScanCurvatureResult,
  type ScanDraftResult,
  type ScanOverhangResult,
  type ScanUndercutResult,
  type ScanZebraResult,
} from './scanQualityAnalysis';
