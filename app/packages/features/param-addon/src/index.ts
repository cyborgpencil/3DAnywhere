export { applyParametricObjectCommand } from '@3da/core';
export { BOLT_MANIFEST, BOLT_TOOL_MANIFEST, NUT_MANIFEST, PARAM_ADDON_MANIFEST } from './manifest';
export { evaluateParamExpr } from './paramExpr';
export {
  BOLT_DEFINITION,
  BOLT_TOOL_DEFINITION,
  BUILTIN_PARAMETRIC_DEFINITIONS,
  CASE_WITH_INSERTS_DEFINITION,
  CLAMPS_DEFINITION,
  CLIP_DEFINITION,
  HOSE_CONNECTOR_DEFINITION,
  VEVOR_HOSE_ADAPTER_DEFINITION,
  TOPHAT_BRACKET_DEFINITION,
  L_BRACKET_DEFINITION,
  LEGACY_PARAMETRIC_DEFINITIONS,
  NUT_DEFINITION,
  ORGANIZER_BIN_DEFINITION,
  PARAMETRIC_ENCLOSURE_DEFINITION,
  RUGGED_BOX_DEFINITION,
  TRACK_SLIDES_DEFINITION,
  T_TRACK_DEFINITION,
  T_TRACK_INSERT_DEFINITION,
  HOOK_DEFINITION,
  GRIP_CYLINDER_DEFINITION,
  RUGGED_JAR_DEFINITION,
  BEARING_DEFINITION,
  BEARING_SIZE_IDS,
  BEARING_SIZE_PRESETS,
  GEAR_DEFINITION,
  applyBearingFieldChange,
  applyBearingModeDefaults,
  bearingPresetValues,
  isStandardBearingSize,
  type BearingSizePresetId,
  type BearingSizeSpec,
  type StandardBearingSizeId,
  findParametricDefinitionById,
  migrateLBracketValues,
  copyLegAToLegBValues,
  resolveDefinitionValues,
} from './builtinDefinitions';
export {
  METRIC_BOLT_SIZES,
  METRIC_STD_LENGTHS_MM,
  SAE_BOLT_SIZES,
  SAE_STD_LENGTHS_IN,
  resolveBoltSpec,
  resolveFastenerSpecByDiameter,
} from './boltTables';
export { emitBoltSolid, emitNutSolid, type FastenerAxisPlacement } from './boltEmitter';
export { buildBoltPlan } from './boltPlan';
export {
  BOX_SEAL_FIELDS,
  annularBandProfile,
  emitBoxSeal,
  readBoxSealParams,
  validateBoxSeal,
  type BoxSealParams,
  type BoxSealPlacement,
  type BoxSealProfile,
  type BoxSealRimGeometry,
} from './boxSealHelper';
export {
  emitBoxWindow,
  makeBoxWindowFields,
  readBoxWindowParams,
  validateBoxWindow,
  type BoxWindowInsertType,
  type BoxWindowParams,
  type BoxWindowSide,
  type BoxWindowWallTarget,
} from './boxWindowHelper';
export { buildClampsPlan } from './clampsPlan';
export { buildClipPlan } from './clipPlan';
export { buildHoseConnectorPlan } from './hoseConnectorPlan';
export {
  buildVevorHoseAdapterPlan,
  computeVevorHoseAdapterGeometry,
  readVevorHoseAdapterDims,
  validateVevorHoseAdapterDims,
  type VevorHoseAdapterDims,
  type VevorHoseAdapterGeometry,
  type VevorHoseEndShape,
  type VevorHoseHoleSpec,
} from './vevorHoseAdapterPlan';
export {
  buildTophatBracketPlan,
  computeTophatGeometry,
  readTophatDims,
  resolveTophatBoreThread,
  validateTophatDims,
  type TophatDims,
  type TophatGeometry,
} from './tophatBracketPlan';
export { buildLBracketPlan, readLBracketDims, type LBracketDims } from './lBracketPlan';
export { computeAutoFitLegValues } from './lBracketHoles';
export { buildOrganizerBinPlan, readOrganizerBinDims } from './organizerBinPlan';
export { buildTrackSlidesPlan } from './trackSlidesPlan';
export {
  buildTTrackCrossSection,
  buildTTrackPlan,
  computeTTrackHolePositions,
  readTTrackDims,
  validateTTrackDims,
  type TTrackDims,
  type TTrackMode,
} from './tTrackPlan';
export {
  buildTTrackInsertPlan,
  readTTrackInsertDims,
  validateTTrackInsertDims,
} from './tTrackInsertPlan';
export {
  buildTInsertCrossSection,
  hexPocketContour,
  resolveInsertFastener,
  resolveInsertHoleXs,
  type ResolvedInsertFastener,
  type TTrackInsertDims,
  type TTrackInsertFastenerSize,
  type TTrackInsertType,
} from './tTrackInsertShapes';
export {
  TTRACK_PROFILES,
  TTRACK_PROFILE_OPTIONS,
  buildTTrackProfileFields,
  resolveTTrackProfileDims,
  resolveTTrackProfileId,
  type TTrackProfileDims,
  type TTrackProfileId,
  type TTrackProfileSpec,
} from './tTrackProfiles';
export {
  buildHookContour,
  buildHookPlan,
  effectiveEndAngleDeg,
  readHookDims,
  validateHookDims,
  type HookEndShape,
} from './hookPlan';
export { buildHookSpineContour, buildRoundHookPlan } from './hookRoundPlan';
export { buildGripCylinderPlan } from './gripCylinderPlan';
export {
  readRuggedJarDims,
  resolveRuggedJarGeometry,
  validateRuggedJar,
  type RuggedJarDims,
  type RuggedJarGeometry,
  type RuggedJarLayoutMode,
} from './ruggedJarDims';
export { buildRuggedJarPlan } from './ruggedJarPlan';
export {
  BEARING_608_DEFAULTS,
  computeBearingGeometry,
  readBearingDims,
  validateBearingDims,
  type BearingDims,
  type BearingGeometry,
  type BearingMode,
} from './bearingDims';
export { buildBearingPlan } from './bearingPlan';
export {
  GEAR_DEFAULTS,
  buildDFlatBoreContour,
  buildGearSectionContour,
  buildKeywayBoreContour,
  buildSpurGearContour,
  computeGearGeometry,
  involuteAlpha,
  readGearDims,
  validateGearDims,
  type GearBoreType,
  type GearDims,
  type GearGeometry,
  type GearHelixHand,
  type GearPressureAngle,
  type GearSizeMode,
  type GearType,
} from './gearInvolute';
export { buildGearPlan, computeGearTwistRad } from './gearPlan';
export {
  WORM_GEAR_DEFAULTS,
  computeWormGearGeometry,
  readWormGearDims,
  validateWormGearDims,
  type WormBoreType,
  type WormBuildLayout,
  type WormDriveMode,
  type WormFrictionMat,
  type WormGearDims,
  type WormGearGeometry,
  type WormHand,
  type WormPressureAngle,
  type WormQMode,
  type WormType,
  type WormUnitMode,
} from './wormGearMath';
export { buildWormGearPlan } from './wormGearPlan';
export {
  registerGripTile,
  getGripTileSpec,
  listGripTileSpecs,
  evaluateTileRelief,
  flattenTileContour,
} from './gripPatternTiles';
export { buildGripPatternFields, readGripPatternParams } from './gripPatternFields';
export {
  resolveGripPattern,
  validateGripPattern,
  buildGripRingSections,
  emitGripCylinderLoft,
} from './gripPatternPlan';
export type {
  BuiltinGripPatternId,
  GripPatternId,
  GripReliefMode,
  GripSpacingMode,
  GripTileContourSpec,
  GripPatternParams,
  GripResolvedSpec,
  GripRingSection,
} from './gripPatternTypes';
export { buildParametricPlan, type ParametricPlanResult } from './buildParametricPlan';
export { computePairCenterDistance, formatPairRatio, resolveMateHand } from './gearPairFields';
export { resolveDefinitionTooltip, resolveParamFieldHelp } from './paramFieldHelp';
export {
  buildParametricGhostMeshes,
  buildParametricGhostPreview,
  type ParametricGhostMeshData,
  type ParametricGhostPreviewData,
} from './parametricGhostMesh';
export { evaluateParametricEnclosure } from './enclosure/enclosurePlan';
export { buildRuggedBox, readRuggedDims, screwDims } from './ruggedBoxPlan';
export { buildRuggedBoxMotionRig, isAnimatableBoxDefinition } from './ruggedBoxMotionRig';
export {
  deleteCustomDefinition,
  exportDefinitionJson,
  loadSavedDefinitions,
  parseDefinitionJson,
  saveCustomDefinition,
} from './definitionStorage';
export {
  LBracketGhostOverlay,
  type ScreenProjection,
  type WorldToScreenProjector,
} from './LBracketGhostOverlay';
export {
  HookGhostCalloutOverlay,
  type HookGhostCalloutOverlayProps,
} from './HookGhostCalloutOverlay';
export {
  HoseAdapterGhostCalloutOverlay,
  type HoseAdapterGhostCalloutOverlayProps,
} from './HoseAdapterGhostCalloutOverlay';
export type { LiveOverlayProjectorWrapper } from './ParamAddonGhostOverlay';
export {
  buildHookCalloutSpecs,
  calloutMatchesField,
  resolveHookPresetTooltip,
  type HookCalloutBuildResult,
  type HookCalloutGroup,
  type HookCalloutSide,
  type HookCalloutSpec,
} from './hookCalloutData';
export { layoutHookCallouts, type HookCalloutLayoutItem } from './hookCalloutLayout';
export { ParamAddonPanel, type ParamAddonPanelProps } from './ParamAddonPanel';
export { GripTilePreview, type GripTilePreviewProps } from './GripTilePreview';
