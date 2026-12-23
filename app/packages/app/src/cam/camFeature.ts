import type { ComputeWorkerLike } from '@3da/compute';

export {
  DEFAULT_CAM_SETUP,
  DEFAULT_CAM_TOOLS,
  DEFAULT_FINISHING_OP,
  computeBodiesBoundsMm,
  computeStockBox,
  detectPartHoles,
  resolveCamProject,
  type Bounds3D,
  type CamDrillHole,
  type IndexedMeshData,
} from '../../../features/cam-mode/src/camDefaults';
export {
  CARVERA_COMMUNITY_GROUP,
  CARVERA_COMMUNITY_TOOLS,
} from '../../../features/cam-mode/src/carveraCommunityTools';
export {
  deletePersistedCamTool,
  mergeCamToolLibrary,
  savePersistedCamTool,
  savePersistedCamToolsBatch,
} from '../../../features/cam-mode/src/camToolLibraryStore';
export {
  CAM_25D_JOB_KIND,
  CAM_3D_RELIEF_JOB_KIND,
  CAM_4AXIS_JOB_KIND,
  CAM_CONTOUR_JOB_KIND,
  CAM_CYLINDER_SIM_JOB_KIND,
  CAM_DRILLING_JOB_KIND,
  CAM_FINISHING_JOB_KIND,
  CAM_LASER_GEN_JOB_KIND,
  CAM_LASER_SIM_JOB_KIND,
  CAM_ROUGHING_JOB_KIND,
  CAM_SIMULATE_GPU_JOB_KIND,
  CAM_SIMULATE_JOB_KIND,
} from '../../../features/cam-mode/src/camJobKinds';
export type { LaserGenerateJobInput } from '../../../features/cam-mode/src/camEngineJob';
export type {
  LaserImageInput,
  LaserImageMode,
  LaserPowerMode,
  LaserToolpathOutput,
  LaserVectorInput,
  LaserVectorMode,
} from '../../../features/cam-mode/src/camLaserEngine';
export type { LaserSimulationResult } from '../../../features/cam-mode/src/camLaserSim';
export { CamLaserPanel, type CamLaserDraft } from '../../../features/cam-mode/src/CamLaserPanel';
export {
  CARVERA_AIR_4AXIS_MM,
  resolveCylinderStockSpec,
  type CamCylinderStockSpec,
  type CamRotaryToolpathInput,
  type CamRotaryToolpathResult,
  type RotaryCollisionWarning,
} from '../../../features/cam-mode/src/cam4Axis';
export type {
  CylinderSimOpPass,
  CylinderSimulationInput,
  CylinderSimulationResult,
} from '../../../features/cam-mode/src/camCylinderSim';
export { Cam4AxisPanel, type Cam4AxisDraft } from '../../../features/cam-mode/src/Cam4AxisPanel';
export {
  analyzeCamMeshIntake,
  type Cam3dReliefInput,
  type CamMeshIntakeAnalysis,
} from '../../../features/cam-mode/src/cam3dRelief';
export {
  extractMeshSilhouetteLoops2d,
  extractSketchLoops2d,
  type Cam2dLoopGroup,
  type Cam2dLoopsResult,
} from '../../../features/cam-mode/src/cam25dLoops';
export type { Cam25dInput, Cam25dKind } from '../../../features/cam-mode/src/cam25dOps';
export { generatePcbIsolation25d } from '../../../features/cam-mode/src/camPcbIsolation';
export { computeCamGeometryHash } from '../../../features/cam-mode/src/camStaleHash';
export type {
  CamToolpathResult,
  FinishingToolpathInput,
} from '../../../features/cam-mode/src/dropCutter';
export type { RoughingToolpathInput } from '../../../features/cam-mode/src/roughing';
export type {
  CamDrillCycle,
  CamDrillCycleKind,
  DrillingToolpathInput,
  DrillingToolpathResult,
} from '../../../features/cam-mode/src/drilling';
export { detectWebGL2OffscreenSupport } from '../../../features/cam-mode/src/camGpuHeightfieldSim';
export type {
  CamSimWarning,
  StockSimulationInput,
  StockSimulationResult,
} from '../../../features/cam-mode/src/stockSim';
export {
  CAM_POST_DIALECTS,
  CARVERA_AIR_MAX_RPM,
  generateCamGcode,
  generateMultiOpCamGcode,
  type CamPostDialectVersion,
  type GenerateGcodeInput,
  type MultiOpGcodeEntry,
  type MultiOpGcodeInput,
} from '../../../features/cam-mode/src/gcodePost';
export {
  lintCamGcode,
  type GcodeLintCode,
  type GcodeLintIssue,
  type GcodeLintOptions,
  type GcodeLintResult,
  type GcodeLintSeverity,
} from '../../../features/cam-mode/src/gcodeLinter';
export { CamSetupPanel } from '../../../features/cam-mode/src/CamSetupPanel';
export { CamToolLibraryPanel } from '../../../features/cam-mode/src/CamToolLibraryPanel';
export {
  CamFinishingPanel,
  type FinishingDraft,
} from '../../../features/cam-mode/src/CamFinishingPanel';
export {
  CamRoughingPanel,
  type RoughingDraft,
} from '../../../features/cam-mode/src/CamRoughingPanel';
export {
  CamDrillingPanel,
  type DrillingDraft,
} from '../../../features/cam-mode/src/CamDrillingPanel';
export { CamSimulationPanel } from '../../../features/cam-mode/src/CamSimulationPanel';
export { Cam25dPanel, type Cam25dDraft } from '../../../features/cam-mode/src/Cam25dPanel';
export { CamOpsPanel, type CamOpsPanelProps } from '../../../features/cam-mode/src/CamOpsPanel';
export {
  CamPostExportPanel,
  type CamPostExportPanelProps,
} from '../../../features/cam-mode/src/CamPostExportPanel';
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
} from '../../../features/cam-mode/src/toolpathIr';
export {
  createDefaultTsCamEngine,
  type CamComputeEngine,
  type CamEngineHooks,
} from '../../../features/cam-mode/src/computeEngine';
export {
  appendLinkedTransition,
  classifyLinkMove,
  validateRapidClearance,
  type CamLinkConfig,
  type CamLinkTier,
  type CamRapidSafetyIssue,
} from '../../../features/cam-mode/src/camLinking';
export {
  CAM_MACHINE_PROFILES,
  CAM_MACHINE_PROFILE_LIST,
  getMachineProfile,
  type CamMachineProfile,
  type CamToolChangeStyle,
} from '../../../features/cam-mode/src/machineProfiles';
export {
  HOBBY_MOD_VISE_DIMENSIONS_MM,
  SMW_PLATE_DIMENSIONS_MM,
  checkToolpathFixtureCollisions,
  computeFixtureKeepOuts,
  type CamFixtureCollision,
  type CamKeepOutBox,
} from '../../../features/cam-mode/src/fixtures';
export {
  CAM_10_POINT_ORIGINS,
  CAM_EXTRA_ORIGINS,
  CAM_WCS_CODES,
  createFlipSetupRecord,
  flipPointForSetup,
  nextWcsCode,
  resolveWcsOriginPoint,
  type CamWcsControlPointOption,
} from '../../../features/cam-mode/src/wcsOrigins';
export {
  generateSetupSheetHtml,
  type SetupSheetInput,
} from '../../../features/cam-mode/src/setupSheet';
export { CamSetupSheetModal } from '../../../features/cam-mode/src/CamSetupSheetModal';
export {
  CAM_SAVED_SETUPS_STORAGE_PREFIX,
  CURRENT_PRESERVED_SETUP_ID,
  SMW_FIXTURE_PLATE_DEFAULT_STOCK_Z_MM,
  SMW_FIXTURE_PLATE_PRESET,
  SMW_FIXTURE_PLATE_REF_TEXT,
  SMW_FIXTURE_PLATE_SETUP_ID,
  buildAutoPreservedCurrentSetup,
  deleteSetup,
  duplicateSetup,
  ensureSavedSetupsInitialized,
  getStockTravelInfo,
  persistSavedSetups,
  renameSetup,
  saveActiveSetup,
  saveSetupAs,
  switchActiveSetup,
  type CamSavedSetupMutationResult,
  type CamSavedSetupsState,
  type CamSetupSnapshot,
  type CamStockTravelInfo,
} from '../../../features/cam-mode/src/camSavedSetups';
export { CamCarveraControllerPanel } from '../../../features/cam-mode/src/CamCarveraControllerPanel';
export {
  extractFlowlineOptions,
  pickDefaultFlowlineGuides,
  type FlowlineFaceOption,
  type FlowlineGuideOption,
  type FlowlineSourceMesh,
} from '../../../features/cam-mode/src/camFlowlineGeometry';
export { type FlowlinePickTarget } from '../../../features/cam-mode/src/CamFlowlineFields';

/** Creates a dedicated CAM compute worker backed by `@3da/compute`. */
export function createCamComputeWorker(): ComputeWorkerLike {
  return new Worker(
    new URL('../../../features/cam-mode/src/camEngine.worker.ts', import.meta.url),
    { type: 'module' },
  ) as unknown as ComputeWorkerLike;
}

/** Creates the WebGL2 OffscreenCanvas heightfield simulation worker (`C37`). */
export function createCamSimGpuWorker(): ComputeWorkerLike {
  return new Worker(
    new URL('../../../features/cam-mode/src/camSimGpu.worker.ts', import.meta.url),
    { type: 'module' },
  ) as unknown as ComputeWorkerLike;
}

export {
  buildMultiOpGcodeForDoc,
  default25dDraft,
  defaultDrillingDraft,
  defaultRoughingDraft,
  resolveFinishingDraft,
  run25dJob,
  runCamWorkerJob,
  runDrillingJob,
  runFinishingJob,
  runRoughingJob,
  toIndexedMeshes,
  toWorkerMeshes,
} from './camJobRunners';
export {
  canAttemptCamSimGpuWorker,
  runCam3dReliefOrZLevelJob,
  runStockSimJob,
  shouldUseCam3dReliefEngine,
} from './camV2Runners';
export {
  default4AxisDraft,
  recordProbeMacroInDoc,
  run4AxisJob,
  runCylinderSimJob,
} from './camV3JobRunners';
export {
  defaultLaserDraft,
  executeLaserGenerate,
  runLaserGenJob,
  runLaserSimJob,
} from './camLaserJobRunners';
export { buildCamMachineVisual, buildCamRailActions, downloadNcText } from './camVisualHelpers';
