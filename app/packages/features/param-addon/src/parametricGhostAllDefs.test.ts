import { describe, expect, it } from 'vitest';
import { isFeatureEnabled } from '@3da/core';
import type { ParamFieldSpec, ParametricObjectDefinition, ParametricValues } from '@3da/core';
import {
  BUILTIN_PARAMETRIC_DEFINITIONS,
  LEGACY_PARAMETRIC_DEFINITIONS,
  resolveDefinitionValues,
} from './builtinDefinitions';
import { buildParametricPlan } from './buildParametricPlan';
import { buildParametricGhostPreview } from './parametricGhostMesh';

const DECLARATIVE_TEST_DEF: ParametricObjectDefinition = {
  id: 'custom-plate-audit',
  name: 'Custom Plate Audit',
  category: 'Custom',
  description: 'Audit fixture for declarative parametric objects.',
  generator: 'declarative',
  fields: [
    { key: 'length', label: 'Length', kind: 'length', defaultValue: 60, min: 20, max: 200 },
    { key: 'width', label: 'Width', kind: 'length', defaultValue: 40, min: 20, max: 200 },
    { key: 'thick', label: 'Thickness', kind: 'length', defaultValue: 8, min: 2, max: 50 },
    { key: 'holeW', label: 'Cut width', kind: 'length', defaultValue: 16, min: 4, max: 40 },
  ],
  ops: [
    {
      name: 'Plate Base',
      op: 'new',
      planeOffsetExpr: '0',
      depthExpr: 'thick',
      rects: [{ xExpr: '-length / 2', yExpr: '-width / 2', wExpr: 'length', hExpr: 'width' }],
    },
    {
      name: 'Center Cutout',
      op: 'cut',
      planeOffsetExpr: '-0.5',
      depthExpr: 'thick + 1',
      rects: [{ xExpr: '-holeW / 2', yExpr: '-holeW / 2', wExpr: 'holeW', hExpr: 'holeW' }],
    },
  ],
};

/**
 * Context overrides applied so conditionally gated fields (behind `disabledWhen*`) can be exercised
 * in an active geometric configuration during the audit.
 */
const CONTEXT_FOR_FIELD: Readonly<Record<string, ParametricValues>> = {
  roundEndID: { endShape: 'round' },
  bottomCornerRadius: { bottomShape: 'rounded-square' },
  bottomCboreDia: { bottomHoleType: 'counterbore' },
  bottomCboreDepth: { bottomHoleType: 'counterbore' },
  bottomSlotLength: { bottomHoleType: 'slotted' },
  topSideThread: { topSideHoleType: 'threaded' },
  topSideCskDia: { topSideHoleType: 'countersunk' },
  topSideCboreDia: { topSideHoleType: 'counterbore' },
  topSideCboreDepth: { topSideHoleType: 'counterbore' },
  topSideSlotLength: { topSideHoleType: 'slotted' },
  boreFloor: { boreThrough: 'blind' },
  boreDiameter: { boreMode: 'smooth', boreDiameter: 36 },
  boreMetricSize: { boreThreadStandard: 'metric' },
  boreUncSize: { boreThreadStandard: 'unc' },
  saeSize: { system: 'sae' },
  trSize: { system: 'tr', modelThreads: true },
  acmeSize: { system: 'acme', modelThreads: true },
  customMajorDiaMm: { system: 'custom', modelThreads: true },
  customPitchMm: { system: 'custom', modelThreads: true },
  customFlankAngleDeg: { system: 'custom', modelThreads: true },
  customCrestFlatMm: { system: 'custom', customCrestFlatMm: 0.4, modelThreads: true },
  customRootFlatMm: { system: 'custom', customRootFlatMm: 0.4, modelThreads: true },
  threadStarts: { system: 'tr', trSize: 'Tr8x8', modelThreads: true },
  threadHand: { system: 'tr', trSize: 'Tr8x8', modelThreads: true },
  partMode: { system: 'metric', metricSize: 'M10', modelThreads: true },
  rodUnthreadedStartMm: {
    partMode: 'threaded-rod',
    system: 'metric',
    metricSize: 'M10',
    lengthMode: 'custom',
    customLengthMm: 60,
    rodUnthreadedStartMm: 4,
    rodUnthreadedEndMm: 0,
    modelThreads: true,
  },
  rodUnthreadedEndMm: {
    partMode: 'threaded-rod',
    system: 'metric',
    metricSize: 'M10',
    lengthMode: 'custom',
    customLengthMm: 60,
    rodUnthreadedStartMm: 0,
    rodUnthreadedEndMm: 4,
    modelThreads: true,
  },
  'bolt.nutStyle': {
    partMode: 'rod-and-nut',
    system: 'tr',
    trSize: 'Tr8x8',
    modelThreads: true,
  },
  'bolt.leadscrewNutLengthRatio': {
    partMode: 'rod-and-nut',
    nutStyle: 'leadscrew-flange',
    system: 'tr',
    trSize: 'Tr8x8',
    modelThreads: true,
  },
  'bolt-tool.leadscrewNutLengthRatio': {
    partMode: 'rod-and-nut',
    nutStyle: 'leadscrew-flange',
    system: 'tr',
    trSize: 'Tr8x8',
    modelThreads: true,
  },
  'nut.leadscrewNutLengthRatio': {
    nutStyle: 'leadscrew-flange',
    system: 'tr',
    trSize: 'Tr8x8',
    modelThreads: true,
  },
  fitPreset: { system: 'tr', trSize: 'Tr8x8', modelThreads: true },
  fitRadialClearanceMm: { system: 'tr', trSize: 'Tr8x8', fitPreset: 'custom', modelThreads: true },
  fitMatesWithMetal: { system: 'tr', trSize: 'Tr8x8', modelThreads: true },
  fitCrestTruncationMm: { system: 'tr', trSize: 'Tr8x8', modelThreads: true },
  fitRootClearanceMm: { system: 'tr', trSize: 'Tr8x8', modelThreads: true },
  fitFirstTurnChamfer: { system: 'tr', trSize: 'Tr8x8', modelThreads: true, enableChamfer: true },
  'nut.fitFirstTurnChamfer': {
    system: 'tr',
    trSize: 'Tr8x8',
    modelThreads: true,
    enableChamfer: true,
  },
  saeLength: { system: 'sae', lengthMode: 'standard' },
  customLengthMm: { lengthMode: 'custom' },
  lengthMode: { lengthMode: 'standard', customLengthMm: 35 },
  chamferMode: { metricSize: 'M10', enableChamfer: true },
  chamferSizeMm: { enableChamfer: true, chamferMode: 'custom' },
  chamferAngleDeg: { enableChamfer: true, chamferMode: 'custom' },
  nutStyle: { partMode: 'nut-only' },
  nutClearanceMm: { partMode: 'nut-only' },
  bottomRadius: { bottomStyle: 'rounded' },
  insideFilletRadius: { bottomStyle: 'rounded' },
  boltSize: { hardwareBolts: true },
  windowSide: { windowEnabled: true, windowWidth: 30, windowHeight: 16 },
  windowInsertType: { windowEnabled: true },
  windowWidth: { windowEnabled: true },
  windowHeight: { windowEnabled: true },
  windowOffsetX: { windowEnabled: true },
  windowOffsetY: { windowEnabled: true },
  windowCornerRadius: { windowEnabled: true },
  windowInsertThickness: { windowEnabled: true, windowInsertType: 'acrylic' },
  windowInsertClearance: { windowEnabled: true, windowInsertType: 'acrylic' },
  sealPlacement: { sealProfile: 'flat-gasket' },
  sealThickness: { sealProfile: 'flat-gasket' },
  sealGrooveWidth: { sealProfile: 'flat-gasket' },
  sealGrooveDepth: { sealProfile: 'flat-gasket' },
  sealExportBody: { sealProfile: 'flat-gasket' },
  cornerChamfer: { cornerStyle: 'chamfered' },
  edgeChamfer: { lidAngleBreak: false, bottomAngleBreak: false },
  latchThickness: { latchStyle: 'clip' },
  clipSnapClearance: { latchStyle: 'clip' },
  ribPitch: { ribs: true },
  ribWidth: { ribs: true },
  ribDepth: { ribs: true },
  handleSlotW: { handle: true },
  handleScrewLen: { handle: true },
  payloadSideClear: { dimensionMode: 'inside' },
  payloadTopClear: { dimensionMode: 'inside' },
  slotClearance: { joinery: 'dado' },
  reveal: { doorStyle: 'inset' },
  hingeSide: { doorStyle: 'single' },
  doorOverlayMode: { doorStyle: 'single' },
  slidingTrackType: { doorStyle: 'sliding', topBottomTOverride: 21 },
  slidingTopGrooveMm: { doorStyle: 'sliding', topBottomTOverride: 21 },
  slidingBottomGrooveMm: { doorStyle: 'sliding', topBottomTOverride: 21 },
  slidingGrooveClearMm: { doorStyle: 'sliding', topBottomTOverride: 21 },
  slidingOverlapMm: { doorStyle: 'sliding', topBottomTOverride: 21 },
  slidingGrooveWebMm: { doorStyle: 'sliding', topBottomTOverride: 21 },
  slidingPanelT: { doorStyle: 'sliding', topBottomTOverride: 21 },
  slidingFingerPull: { doorStyle: 'sliding', topBottomTOverride: 21 },
  baseHeight: { baseEnabled: true },
  drawerCount: { baseEnabled: true },
  endAHeight: { endAShape: 'rectangle' },
  endBHeight: { endBShape: 'rectangle' },
  barbHeight: { barbCount: 2 },
  threadPitch: { threadedEnd: 'endA' },
  flangeWidth: { flange: true },
  flangeHoles: { flange: true },
  saeScrewSize: { screwSystem: 'sae' },
  slotLength: { mountType: 'slot' },
  discJoinMode: { mountingDisc: true },
  discDia: { mountingDisc: true },
  discHoles: { mountingDisc: true },
  discHoleDia: { mountingDisc: true },
  bridgeLength: { mountingDisc: true, discJoinMode: 'bridge' },
  edgeFillet: { endATipStyle: 'flat' },
  'hook.endAShape': { endAShape: 'square', endAInnerSize: 22, endAOpening: 22 },
  'hook.endAInnerSize': { endAShape: 'square', endAOpening: 22 },
  'hook.endAInnerWidth': { endAShape: 'rectangle', endAOpening: 32 },
  'hook.endAInnerDepth': { endAShape: 'rectangle', endAOpening: 32 },
  'hook.endACornerRadius': { endAShape: 'square', endAInnerSize: 22, endAOpening: 22 },
  'hook.endBShape': { endBShape: 'rectangle', endBInnerWidth: 32, endBOpening: 32 },
  'hook.endBInnerSize': { endBShape: 'square', endBOpening: 22 },
  'hook.endBInnerWidth': { endBShape: 'rectangle', endBOpening: 32 },
  'hook.endBInnerDepth': { endBShape: 'rectangle', endBOpening: 32 },
  'hook.endBCornerRadius': { endBShape: 'square', endBInnerSize: 22, endBOpening: 22 },
  gripCountAround: { gripSpacingMode: 'count' },
  gripRows: { gripSpacingMode: 'count' },
  'rugged-jar.threadPitch': { lidHeight: 22, height: 52, threadTurns: 2 },
  'rugged-jar.threadTurns': { lidHeight: 22, height: 52, threadPitch: 2.5 },
  legAHoleRows: { width: 80, legA: 120, legAHoles: 2, legAHoleRows: 2 },
  legAHoleRowSpacing: { width: 80, legA: 120, legAHoles: 2, legAHoleRows: 2 },
  legAHoleCbDia: { legAHoleType: 'counterbore', legAHoleDia: 6.4, legAHoleCbDia: 12 },
  legAHoleCbDepth: {
    legAHoleType: 'counterbore',
    legAHoleDia: 6.4,
    legAHoleCbDia: 12,
    legAHoleCbDepth: 2.5,
  },
  legAHoleCsDia: { legAHoleType: 'countersink', legAHoleDia: 6.4, legAHoleCsDia: 13 },
  legAHoleCsAnglePreset: { legAHoleType: 'countersink', legAHoleDia: 6.4, legAHoleCsDia: 13 },
  legAHoleCsCustomAngle: {
    legAHoleType: 'countersink',
    legAHoleDia: 6.4,
    legAHoleCsDia: 13,
    legAHoleCsAnglePreset: 'custom',
    legAHoleCsCustomAngle: 82,
  },
  legAHoleThreadStandard: { legAHoleType: 'threaded', legAHoleThreadStandard: 'metric' },
  legAHoleThreadMetricSize: { legAHoleType: 'threaded', legAHoleThreadStandard: 'metric' },
  legAHoleThreadSaeSize: { legAHoleType: 'threaded', legAHoleThreadStandard: 'sae' },
  legAHoleThreadTrSize: { legAHoleType: 'threaded', legAHoleThreadStandard: 'tr' },
  legAHoleThreadAcmeSize: { legAHoleType: 'threaded', legAHoleThreadStandard: 'acme' },
  legAHoleCustomThreadDia: {
    legAHoleType: 'threaded',
    legAHoleThreadStandard: 'custom',
    legAHoleCustomThreadDia: 10,
  },
  legAHoleCustomThreadPitch: {
    legAHoleType: 'threaded',
    legAHoleThreadStandard: 'custom',
    legAHoleCustomThreadPitch: 1.5,
  },
  legAHoleThreadFit: { legAHoleType: 'threaded', legAHoleThreadStandard: 'metric' },
  legBHoleRows: { width: 80, legB: 120, legBHoles: 2, legBHoleRows: 2 },
  legBHoleRowSpacing: { width: 80, legB: 120, legBHoles: 2, legBHoleRows: 2 },
  legBHoleCbDia: { legBHoleType: 'counterbore', legBHoleDia: 6.4, legBHoleCbDia: 12 },
  legBHoleCbDepth: {
    legBHoleType: 'counterbore',
    legBHoleDia: 6.4,
    legBHoleCbDia: 12,
    legBHoleCbDepth: 2.5,
  },
  legBHoleCsDia: { legBHoleType: 'countersink', legBHoleDia: 6.4, legBHoleCsDia: 13 },
  legBHoleCsAnglePreset: { legBHoleType: 'countersink', legBHoleDia: 6.4, legBHoleCsDia: 13 },
  legBHoleCsCustomAngle: {
    legBHoleType: 'countersink',
    legBHoleDia: 6.4,
    legBHoleCsDia: 13,
    legBHoleCsAnglePreset: 'custom',
    legBHoleCsCustomAngle: 82,
  },
  legBHoleThreadStandard: {
    legAHoles: 2,
    legBHoleType: 'threaded',
    legBHoleThreadStandard: 'metric',
  },
  legBHoleThreadMetricSize: { legBHoleType: 'threaded', legBHoleThreadStandard: 'metric' },
  legBHoleThreadSaeSize: { legBHoleType: 'threaded', legBHoleThreadStandard: 'sae' },
  legBHoleThreadTrSize: { legBHoleType: 'threaded', legBHoleThreadStandard: 'tr' },
  legBHoleThreadAcmeSize: { legBHoleType: 'threaded', legBHoleThreadStandard: 'acme' },
  legBHoleCustomThreadDia: {
    legBHoleType: 'threaded',
    legBHoleThreadStandard: 'custom',
    legBHoleCustomThreadDia: 10,
  },
  legBHoleCustomThreadPitch: {
    legBHoleType: 'threaded',
    legBHoleThreadStandard: 'custom',
    legBHoleCustomThreadPitch: 1.5,
  },
  legBHoleThreadFit: { legBHoleType: 'threaded', legBHoleThreadStandard: 'metric' },
  't-track.trackWidth': { profilePreset: 'custom' },
  't-track.depth': { profilePreset: 'custom' },
  't-track.slotInnerWidth': { profilePreset: 'custom', trackWidth: 26 },
  't-track.slotOpening': { profilePreset: 'custom' },
  't-track.wallUnderLip': { profilePreset: 'custom' },
  't-track.lipThickness': { profilePreset: 'custom' },
  't-track.cutterClearance': { mode: 'cutter' },
  't-track.cutterOvercut': { mode: 'cutter' },
  't-track-insert.trackWidth': { profilePreset: 'custom', insertType: 'end-cap' },
  't-track-insert.depth': { profilePreset: 'custom' },
  't-track-insert.slotInnerWidth': { profilePreset: 'custom', trackWidth: 26 },
  't-track-insert.slotOpening': { profilePreset: 'custom' },
  't-track-insert.wallUnderLip': { profilePreset: 'custom' },
  't-track-insert.lipThickness': { profilePreset: 'custom' },
  't-track-insert.neckWidth': { insertType: 'stop-block', neckWidth: 7.4 },
  't-track-insert.stopHeight': { insertType: 'stop-block' },
  't-track-insert.holeSpacing': {
    insertType: 'insert-plate',
    length: 120,
    holeSpacing: 30,
    endHoleOffset: 20,
  },
  't-track-insert.endHoleOffset': { insertType: 'insert-plate', length: 80 },
  'bearing.easeGap': { mode: 'print-in-place' },
  'bearing.bore': { sizePreset: 'custom' },
  'bearing.outerDia': { sizePreset: 'custom' },
  'bearing.width': { sizePreset: 'custom' },
  'bearing.ballCount': { sizePreset: 'custom', ballCount: 7 },
  'bearing.ballDia': { sizePreset: 'custom', ballDia: 3.969, pitchDia: 14.7 },
  'bearing.pitchDia': { sizePreset: 'custom' },
  'bearing.innerShoulderDia': { sizePreset: 'custom' },
  'bearing.outerShoulderDia': { sizePreset: 'custom' },
  'bearing.edgeChamfer': { sizePreset: 'custom' },
  'gear.sizeMode': { pitchDia: 36, teeth: 20 },
  'gear.pitchDia': { sizeMode: 'pitch-diameter', pitchDia: 36, teeth: 24 },
  'gear.pressureAngle': { teeth: 24 },
  'gear.profileShift': { profileShift: 0.2 },
  'gear.keywayWidth': { boreType: 'keyway', boreDia: 8, keywayWidth: 2, keywayDepth: 1 },
  'gear.keywayDepth': { boreType: 'keyway', boreDia: 8, keywayWidth: 2, keywayDepth: 1 },
  'gear.hubDia': { hubEnabled: true, hubDia: 14, hubLength: 6 },
  'gear.hubLength': { hubEnabled: true, hubDia: 14, hubLength: 6 },
  'gear.lighteningHoles': { teeth: 32, boreDia: 6, lighteningHoles: 4 },
  'gear.gearType': { gearType: 'spur' },
  'gear.helixAngle': { gearType: 'helical', helixAngle: 20 },
  'gear.helixHand': { gearType: 'helical', helixAngle: 20 },
  'gear.rackLength': { gearType: 'rack', rackLength: 60 },
  'gear.rackHeight': { gearType: 'rack', rackHeight: 10 },
  'gear.rackMountHoles': { gearType: 'rack', rackMountHoles: false },
  'gear.rackIncludePinion': { gearType: 'rack', rackIncludePinion: true },
  'gear.pairEnabled': { pairEnabled: true },
  'gear.pairTeeth2': { pairEnabled: true, pairTeeth2: 36 },
  'gear.pairIncludePlate': { pairEnabled: true, pairIncludePlate: true },
  'gear.pairPlateThickness': { pairEnabled: true, pairIncludePlate: true, pairPlateThickness: 6 },
  'gear.wormType': { gearType: 'worm' },
  'gear.wormDriveMode': { gearType: 'worm', wormTargetRatio: 24 },
  'gear.wormStarts': { gearType: 'worm' },
  'gear.wormWheelTeeth': { gearType: 'worm', wormDriveMode: 'teeth' },
  'gear.wormTargetRatio': { gearType: 'worm', wormDriveMode: 'ratio', wormTargetRatio: 24 },
  'gear.wormUnitMode': { gearType: 'worm', wormDp: 12 },
  'gear.wormModule': { gearType: 'worm', wormUnitMode: 'module' },
  'gear.wormDp': { gearType: 'worm', wormUnitMode: 'dp', wormDp: 16 },
  'gear.wormPressureAngle': { gearType: 'worm' },
  'gear.wormQMode': { gearType: 'worm', wormPitchDia: 18 },
  'gear.wormQ': { gearType: 'worm', wormQMode: 'q' },
  'gear.wormPitchDia': { gearType: 'worm', wormQMode: 'pitch-dia', wormPitchDia: 15 },
  'gear.wormLeadAngleDeg': { gearType: 'worm', wormQMode: 'lead-angle', wormLeadAngleDeg: 5.71 },
  'gear.wormCenterDist': { gearType: 'worm', wormQMode: 'center-distance', wormCenterDist: 30 },
  'gear.wormHand': { gearType: 'worm' },
  'gear.wormEase': { gearType: 'worm' },
  'gear.wormBuildLayout': { gearType: 'worm' },
  'gear.wormLength': { gearType: 'worm', wormType: 'cylindrical' },
  'gear.wormWrapAngleDeg': { gearType: 'worm', wormType: 'double-enveloping' },
  'gear.wormThroatOverride': {
    gearType: 'worm',
    wormType: 'double-enveloping',
    wormThroatDia: 16,
  },
  'gear.wormThroatDia': {
    gearType: 'worm',
    wormType: 'double-enveloping',
    wormThroatOverride: true,
  },
  'gear.wormChamfer': { gearType: 'worm' },
  'gear.wormBoreType': { gearType: 'worm' },
  'gear.wormBoreDia': { gearType: 'worm', wormBoreDia: 5 },
  'gear.wormHubEnabled': { gearType: 'worm' },
  'gear.wormHubDia': { gearType: 'worm', wormHubEnabled: true, wormHubDia: 9.5, wormHubLength: 6 },
  'gear.wormHubLength': {
    gearType: 'worm',
    wormHubEnabled: true,
    wormHubDia: 9.5,
    wormHubLength: 6,
  },
  'gear.wheelFaceWidth': { gearType: 'worm', wormType: 'cylindrical' },
  'gear.wheelWrapAngleDeg': { gearType: 'worm', wormType: 'single-enveloping' },
  'gear.wheelFaceWidthAuto': {
    gearType: 'worm',
    wormType: 'single-enveloping',
    wheelThroatFaceWidth: 14,
  },
  'gear.wheelThroatFaceWidth': {
    gearType: 'worm',
    wormType: 'single-enveloping',
    wheelFaceWidthAuto: false,
  },
  'gear.wheelThroatOverride': {
    gearType: 'worm',
    wormType: 'single-enveloping',
    wheelThroatDia: 48.5,
    wheelThroatRadius: 5.5,
    wheelOutsideDia: 50.5,
  },
  'gear.wheelThroatDia': {
    gearType: 'worm',
    wormType: 'single-enveloping',
    wheelThroatOverride: true,
    wheelOutsideDia: 50.5,
  },
  'gear.wheelThroatRadius': {
    gearType: 'worm',
    wormType: 'single-enveloping',
    wheelThroatOverride: true,
    wheelOutsideDia: 51,
  },
  'gear.wheelOutsideDia': {
    gearType: 'worm',
    wormType: 'single-enveloping',
    wheelThroatOverride: true,
    wheelOutsideDia: 49.5,
  },
  'gear.wheelChamfer': { gearType: 'worm' },
  'gear.wheelBoreType': { gearType: 'worm' },
  'gear.wheelBoreDia': { gearType: 'worm', wheelBoreDia: 5 },
  'gear.wheelHubEnabled': { gearType: 'worm' },
  'gear.wheelHubDia': {
    gearType: 'worm',
    wheelHubEnabled: true,
    wheelHubDia: 16,
    wormHubLength: 6,
  },
  'gear.wheelHubLength': {
    gearType: 'worm',
    wheelHubEnabled: true,
    wheelHubDia: 16,
    wheelHubLength: 6,
  },
};

/** Fields verified to be BOM / Cut-List / UI metadata only (or equivalent variant when independent). */
const NON_GEOMETRIC_METADATA_FIELDS: Readonly<Record<string, ReadonlySet<string>>> = {
  'parametric-enclosure': new Set([
    'units',
    'payloadWeightKg',
    'sheetPreset',
    'kerf',
    'fit',
    'sheetW',
    'sheetH',
    'bitDia',
    'relief',
    'fasteners',
    'latchType',
    'gasketCompression',
    'slidingPanelMaterial',
    'windowMaterial',
    'casterRatingKg',
    'drawerSlide',
    'drawerSlideLen',
  ]),
  'case-with-inserts': new Set(['hardwareBolts']),
  'rugged-box': new Set(['screwSize', 'hingeSide']),
  't-track-insert': new Set(['lipThickness']),
  gear: new Set(['wormFrictionMat']),
};

const EXPLICIT_CHOICE_ALT: Readonly<Record<string, string>> = {
  'hose-connector.connectorType': 'elbow-45',
};

function pickAlternateValue(
  defId: string,
  field: ParamFieldSpec,
  current: number | string | boolean,
): number | string | boolean | null {
  if (field.kind === 'boolean') return !current;
  if (field.kind === 'choice') {
    const forced = EXPLICIT_CHOICE_ALT[`${defId}.${field.key}`];
    if (forced && forced !== String(current)) return forced;
    const opts = field.options ?? [];
    const alt = opts.find((o) => o.value !== String(current));
    return alt ? alt.value : null;
  }
  const num = typeof current === 'number' ? current : Number(field.defaultValue);
  const step = field.step ?? (field.kind === 'integer' ? 1 : 1);
  const delta =
    field.kind === 'integer'
      ? Math.max(1, Math.round(step))
      : Math.max(step, Math.abs(num) * 0.25, 1);
  const candidates = [num + delta, num - delta, num + step, num - step];
  for (const cand of candidates) {
    const rounded = field.kind === 'integer' ? Math.round(cand) : Math.round(cand * 100) / 100;
    if (rounded === num) continue;
    if (field.min !== undefined && rounded < field.min) continue;
    if (field.max !== undefined && rounded > field.max) continue;
    return rounded;
  }
  return null;
}

function buildGhostFor(
  def: ParametricObjectDefinition,
  values: ParametricValues,
): { readonly valid: boolean; readonly fingerprint: string; readonly errors: readonly string[] } {
  const plan = buildParametricPlan(def, values, { componentId: 'c_main' });
  if (!plan.valid || !plan.input) {
    return { valid: false, fingerprint: '', errors: plan.errors };
  }
  const preview = buildParametricGhostPreview(plan.input);
  return { valid: true, fingerprint: preview.fingerprint, errors: [] };
}

describe('Parametric live ghost audit across all definitions and controls', () => {
  const ALL_DEFS: readonly ParametricObjectDefinition[] = [
    ...BUILTIN_PARAMETRIC_DEFINITIONS,
    ...LEGACY_PARAMETRIC_DEFINITIONS,
    DECLARATIVE_TEST_DEF,
  ];

  it('builds a non-empty additive ghost preview for every built-in, legacy, and declarative definition', () => {
    for (const def of ALL_DEFS) {
      const defaults = resolveDefinitionValues(def);
      const plan = buildParametricPlan(def, defaults, { componentId: 'c_main' });
      expect(plan.valid, `${def.id} defaults invalid: ${plan.errors.join('; ')}`).toBe(true);
      const preview = buildParametricGhostPreview(plan.input);
      expect(preview.addTriangles, `${def.id} missing add triangles`).toBeGreaterThan(0);
      expect(preview.fingerprint, `${def.id} missing fingerprint`).not.toBe('');
      for (const preset of def.presets ?? []) {
        const presetVals = resolveDefinitionValues(def, preset.values);
        const presetPlan = buildParametricPlan(def, presetVals, { componentId: 'c_main' });
        expect(presetPlan.valid, `${def.id} preset ${preset.id} invalid`).toBe(true);
        const presetPreview = buildParametricGhostPreview(presetPlan.input);
        expect(presetPreview.addTriangles, `${def.id} preset ${preset.id} empty`).toBeGreaterThan(
          0,
        );
      }
    }
  });

  it('updates ghost fingerprint on every geometric field change across all definitions', () => {
    const unchanged: string[] = [];
    for (const def of ALL_DEFS) {
      const skipped = NON_GEOMETRIC_METADATA_FIELDS[def.id] ?? new Set<string>();
      for (const field of def.fields) {
        if (skipped.has(field.key)) continue;
        // Legacy fields replaced by a shared block while their flag is on (e.g. nutClearanceMm -> Fit preset).
        if (field.hideWhenFeatureFlag && isFeatureEnabled(field.hideWhenFeatureFlag)) continue;
        const ctx = CONTEXT_FOR_FIELD[`${def.id}.${field.key}`] ?? CONTEXT_FOR_FIELD[field.key];
        const baseVals = resolveDefinitionValues(def, ctx);
        const baseRes = buildGhostFor(def, baseVals);
        if (!baseRes.valid) {
          unchanged.push(
            `${def.id}.${field.key}: base context invalid (${baseRes.errors.join(', ')})`,
          );
          continue;
        }
        const currentVal = baseVals[field.key] ?? field.defaultValue;
        const alt = pickAlternateValue(def.id, field, currentVal);
        if (alt === null) {
          unchanged.push(`${def.id}.${field.key}: no alternate value`);
          continue;
        }
        let nextRes = buildGhostFor(def, { ...baseVals, [field.key]: alt });
        if (!nextRes.valid && field.kind !== 'choice' && field.kind !== 'boolean') {
          const step = field.step ?? 1;
          const smaller =
            typeof currentVal === 'number'
              ? field.kind === 'integer'
                ? currentVal - 1
                : currentVal - step
              : alt;
          nextRes = buildGhostFor(def, { ...baseVals, [field.key]: smaller });
        }
        if (!nextRes.valid) {
          unchanged.push(
            `${def.id}.${field.key}: alternate value ${String(alt)} invalid (${nextRes.errors.join(', ')})`,
          );
          continue;
        }
        if (nextRes.fingerprint === baseRes.fingerprint) {
          unchanged.push(
            `${def.id}.${field.key} (${String(currentVal)} -> ${String(alt)}): fingerprint unchanged (${baseRes.fingerprint})`,
          );
        }
      }
    }
    expect(unchanged).toEqual([]);
  });
});
