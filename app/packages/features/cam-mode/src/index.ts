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
  simulateStockRemoval,
  type StockSimulationInput,
  type StockSimulationResult,
} from './stockSim';
export {
  CAM_CONTOUR_JOB_KIND,
  CAM_DRILLING_JOB_KIND,
  CAM_FINISHING_JOB_KIND,
  CAM_ROUGHING_JOB_KIND,
  CAM_SIMULATE_JOB_KIND,
  runCamContourComputeJob,
  runCamDrillingComputeJob,
  runCamFinishingComputeJob,
  runCamRoughingComputeJob,
  runCamSimulateComputeJob,
} from './camEngineJob';
export { CARVERA_AIR_MAX_RPM, generateCamGcode, type GenerateGcodeInput } from './gcodePost';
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
