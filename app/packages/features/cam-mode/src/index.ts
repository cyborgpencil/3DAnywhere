export { CAM_MODE_RAIL_DESCRIPTORS } from './manifest';
export {
  DEFAULT_CAM_SETUP,
  DEFAULT_CAM_TOOLS,
  DEFAULT_FINISHING_OP,
  computeBodiesBoundsMm,
  computeStockBox,
  resolveCamProject,
  type Bounds3D,
  type IndexedMeshData,
} from './camDefaults';
export {
  buildDropTriangles,
  dropCutterZAt,
  generateParallelFinishing,
  generateWaterlineFinishing,
  summarizeCamSegments,
  type CamToolpathResult,
  type DropTriangle,
  type FinishingToolpathInput,
} from './dropCutter';
export { generateContour3d, generatePocketRoughing, type RoughingToolpathInput } from './roughing';
export {
  detectPartHoles,
  generateDrillingToolpath,
  type CamDrillCycle,
  type CamDrillCycleKind,
  type CamDrillHole,
  type DrillingToolpathInput,
  type DrillingToolpathResult,
} from './drilling';
export {
  CAM_SIM_MAX_CELLS,
  computeSimGridDims,
  simulateStockRemoval,
  type CamHeightfieldDirtyBounds,
  type CamSimWarning,
  type CamSimWarningKind,
  type CamStockHeightfield,
  type SimGridDims,
  type StockSimulationInput,
  type StockSimulationResult,
} from './stockSim';
export {
  parseCamGcodeToSegments,
  type ParsedCamGcodeResult,
  type ParsedGcodeToolChange,
} from './gcodeParser';
export {
  buildBvhDropCutter,
  queryBvhDropCutterZ,
  type BvhTriangle,
  type FlatBvhDropCutter,
} from './bvhDropCutter';
export {
  CAM_STL_DECIMATE_WARN_DESKTOP,
  CAM_STL_DECIMATE_WARN_MOBILE,
  analyzeCamMeshIntake,
  generate3dReliefToolpath,
  generateZLevelRoughingWithIslands,
  type Cam3dReliefInput,
  type CamMeshIntakeAnalysis,
} from './cam3dRelief';
export {
  CAM_25D_JOB_KIND,
  CAM_3D_RELIEF_JOB_KIND,
  CAM_CONTOUR_JOB_KIND,
  CAM_DRILLING_JOB_KIND,
  CAM_FINISHING_JOB_KIND,
  CAM_ROUGHING_JOB_KIND,
  CAM_SIMULATE_JOB_KIND,
  runCam25dComputeJob,
  runCam3dReliefComputeJob,
  runCamContourComputeJob,
  runCamDrillingComputeJob,
  runCamFinishingComputeJob,
  runCamRoughingComputeJob,
  runCamSimulateComputeJob,
} from './camEngineJob';
export {
  CARVERA_AIR_COLLETS,
  CAM_MATERIAL_PRESETS,
  CAM_TOOL_GROUPS,
  CAM_TOOL_KINDS,
  calculateFeedsAndSpeeds,
  type CamColletPreset,
} from './toolLibraryPresets';
export {
  CAM_TOOL_CSV_COLUMNS,
  exportToolsToCsv,
  importToolsFromCsv,
  type CsvImportResult,
} from './toolLibraryCsv';
export {
  extractMeshSilhouetteLoops2d,
  extractSketchLoops2d,
  type Cam2dLoopGroup,
  type Cam2dLoopsResult,
} from './cam25dLoops';
export {
  generateContour25d,
  generateFacing25d,
  offsetRegionPaths,
  type Cam25dInput,
  type Cam25dKind,
} from './cam25dOps';
export {
  generateCam25dToolpath,
  generateCustomGcode25d,
  generateEngrave25d,
  generatePocket25d,
  generateVCarve25d,
} from './cam25dPocketVcarve';
export {
  computeChamferGeometry,
  generateAdaptive25d,
  generateChamfer25d,
  generateRest25d,
  type CamChamferParams,
} from './cam25dAdvanced';
export {
  CAM_POST_DIALECTS,
  CARVERA_AIR_MAX_RPM,
  generateCamGcode,
  generateMultiOpCamGcode,
  type CamPostDialectVersion,
  type GenerateGcodeInput,
  type MultiOpGcodeEntry,
  type MultiOpGcodeInput,
} from './gcodePost';
export {
  lintCamGcode,
  type GcodeLintCode,
  type GcodeLintIssue,
  type GcodeLintOptions,
  type GcodeLintResult,
  type GcodeLintSeverity,
} from './gcodeLinter';
export { CamSetupPanel } from './CamSetupPanel';
export { CamToolLibraryPanel } from './CamToolLibraryPanel';
export { CamFinishingPanel, type FinishingDraft } from './CamFinishingPanel';
export { CamRoughingPanel, type RoughingDraft } from './CamRoughingPanel';
export { CamDrillingPanel, type DrillingDraft } from './CamDrillingPanel';
export { CamSimulationPanel } from './CamSimulationPanel';
export { CamPostExportPanel, type CamPostExportPanelProps } from './CamPostExportPanel';
export { Cam25dPanel, type Cam25dDraft } from './Cam25dPanel';
export { CamOpsPanel, type CamOpsPanelProps } from './CamOpsPanel';
export { computeCamGeometryHash } from './camStaleHash';
export {
  CAM_IR_MOVE,
  CamToolpathIrBuilder,
  collectIrTransferables,
  linearizeArcPoints,
  segmentsToToolpathIr,
  toolpathIrToSegments,
  type CamIrMoveKind,
  type CamToolpathIR,
  type CamToolpathIrMeta,
} from './toolpathIr';
export {
  createDefaultTsCamEngine,
  type CamComputeEngine,
  type CamEngineHooks,
} from './computeEngine';
export {
  appendLinkedTransition,
  classifyLinkMove,
  validateRapidClearance,
  type CamLinkConfig,
  type CamLinkTier,
  type CamRapidSafetyIssue,
} from './camLinking';
export {
  CAM_MACHINE_PROFILES,
  CAM_MACHINE_PROFILE_LIST,
  getMachineProfile,
  type CamMachineProfile,
  type CamToolChangeStyle,
} from './machineProfiles';
export {
  HOBBY_MOD_VISE_DIMENSIONS_MM,
  SMW_PLATE_DIMENSIONS_MM,
  checkToolpathFixtureCollisions,
  computeFixtureKeepOuts,
  type CamFixtureCollision,
  type CamKeepOutBox,
} from './fixtures';
export {
  CAM_10_POINT_ORIGINS,
  CAM_EXTRA_ORIGINS,
  CAM_WCS_CODES,
  createFlipSetupRecord,
  flipPointForSetup,
  nextWcsCode,
  resolveWcsOriginPoint,
  type CamWcsControlPointOption,
} from './wcsOrigins';
export { generateSetupSheetHtml, type SetupSheetInput } from './setupSheet';
export { CamSetupSheetModal } from './CamSetupSheetModal';
