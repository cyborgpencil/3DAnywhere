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
  type CamSimBackend,
  type CamSimWarning,
  type CamSimWarningKind,
  type CamStockHeightfield,
  type SimGridDims,
  type StockSimulationInput,
  type StockSimulationResult,
} from './stockSim';
export {
  createWebGL2HeightfieldSession,
  decodeRgbaHeightsToGrid,
  detectWebGL2OffscreenSupport,
  encodeNormalizedDepth24,
  type CamGpuHeightfieldSession,
  type CamSimWebGL2Support,
} from './camGpuHeightfieldSim';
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
  runCam25dComputeJob,
  runCam3dReliefComputeJob,
  runCam4AxisComputeJob,
  runCamContourComputeJob,
  runCamCylinderSimComputeJob,
  runCamDrillingComputeJob,
  runCamFinishingComputeJob,
  runCamLaserGenComputeJob,
  runCamLaserSimComputeJob,
  runCamRoughingComputeJob,
  runCamSimulateComputeJob,
  type LaserGenerateJobInput,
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
export * from './carveraCommunityTools';
export * from './camToolLibraryStore';
export {
  CAM_SHOW_MILL_HEAD_STORAGE_KEY,
  readShowMillHeadPref,
  writeShowMillHeadPref,
} from './camSimPlayback';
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
export { generatePcbIsolation25d } from './camPcbIsolation';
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
export * from './camSavedSetups';
export {
  classifyTriangleSlopeDeg,
  computeScallopStepoverMm,
  generatePencilFinishing,
  generateScallopFinishing,
  generateSteepShallowFinishing,
  generateTrueWaterlineFinishing,
  intersectTriAtZ,
  sliceMeshAtZLoops,
  type FinishingV3Input,
} from './cam3dFinishingV3';
export {
  CARVERA_AIR_4AXIS_MM,
  checkRotaryKeepOutCollisions,
  computeG93InverseTimeFeed,
  generateRotaryIndexedToolpath,
  generateRotaryWrapToolpath,
  resolveCylinderStockSpec,
  type CamCylinderStockSpec,
  type CamRotaryToolpathInput,
  type CamRotaryToolpathResult,
  type RotaryCollisionWarning,
} from './cam4Axis';
export {
  simulateCylinderStockRemoval,
  type CylinderSimOpPass,
  type CylinderSimulationInput,
  type CylinderSimulationResult,
} from './camCylinderSim';
export {
  CARVERA_MAX_PROBE_FEED_MM_MIN,
  generateCamProbeMacroGcode,
  type CamProbeMacroInput,
} from './camProbing';
export {
  XMODEM_8K_PAYLOAD_BYTES,
  XMODEM_ACK,
  XMODEM_EOT,
  XMODEM_NAK,
  XMODEM_STX,
  XMODEM_SUB,
  crc16Ccitt,
  encodeXmodem8kPacket,
  hasWebSerialApi,
  isDirectUsbSendAllowed,
  uploadFileXmodem8k,
  type CamSerialPortLike,
  type XmodemUploadResult,
} from './camSerialTransport';
export { Cam4AxisPanel, type Cam4AxisDraft } from './Cam4AxisPanel';
export { CamProbeSendPanel } from './CamProbeSendPanel';
export {
  XTOOL_D1_PRO_MAX_S,
  XTOOL_D1_PRO_MAX_X_MM_MIN,
  XTOOL_D1_PRO_Y_ACCEL_MM_S2,
  generateLaserFrameGcode,
  generateLaserGcode,
  generateLaserVectorToolpath,
  scaleLaserPowerS,
  type LaserImageInput,
  type LaserImageMode,
  type LaserPowerMode,
  type LaserToolpathOutput,
  type LaserVectorInput,
  type LaserVectorMode,
} from './camLaserEngine';
export { generateLaserImageToolpath } from './camLaserRaster';
export {
  parseLaserGcodeMoves,
  simulateLaserGcode,
  type LaserSimWarning,
  type LaserSimulationResult,
} from './camLaserSim';
export {
  XTOOL_D1_BAUD_RATE,
  XTOOL_D1_HTTP_PORT,
  XTOOL_D1_USB_PRODUCT_ID,
  XTOOL_D1_USB_VENDOR_ID,
  XTOOL_D1_WS_PORT,
  buildXtoolWifiActionUrl,
  buildXtoolWifiUploadSpec,
  defaultLaserSafetyChecklist,
  isLaserDirectSendAllowed,
  normalizeXtoolHost,
  parseXtoolStatusMessage,
  sendLaserEmergencyCommand,
  streamLaserGcodeOverSerial,
  uploadToXtoolWifi,
  validateLaserSafetyChecklist,
  type LaserSafetyChecklist,
  type LaserSendResult,
  type XtoolMachineState,
  type XtoolStatusSnapshot,
} from './camLaserConnect';
export * from './camLaserDetect';
export { CamLaserConnectPanel, type CamLaserConnectPanelProps } from './CamLaserConnectPanel';
export { CamLaserPanel, type CamLaserDraft, type CamLaserPanelTab } from './CamLaserPanel';
export {
  CARVERA_DEFAULT_BAUD,
  CARVERA_FTDI_PID,
  CARVERA_FTDI_VID,
  MAKERA_MAX_PAYLOAD_BYTES,
  CARVERA_TCP_PORT,
  CARVERA_UDP_DISCOVERY_PORT,
  MAKERA_FRAME_FOOTER,
  MAKERA_FRAME_HEADER,
  MAKERA_FRAME_TYPE,
  buildConfigSetCommand,
  buildJogCommand,
  buildProbeCommand,
  buildSetZeroCommand,
  buildSpindleCommand,
  buildToolChangeCommand,
  canExecuteMachineMotion,
  decodeMakeraFrames,
  encodeMakeraFrame,
  escapeSmoothiePath,
  parseCarveraDiscoveryLine,
  parseCarveraStatusReport,
  type CarveraDiscoveryEntry,
  type CarveraStatusReport,
  type MakeraDecodedFrame,
  type MakeraFrameType,
} from './carveraProtocol';
export {
  CarveraControllerClient,
  isCarveraControlAllowed,
  type CarveraSdUploadResult,
  type CarveraWireMode,
  type MachineTransport,
  type MachineTransportKind,
} from './carveraTransport';
export { CarveraJogSpindleTab, CarveraProbeSettingsTab } from './CamCarveraControlTabs';
export {
  CarveraLink,
  type CarveraLinkSnapshot,
  type CarveraLinkState,
  type CarveraLinkTransport,
} from './carveraLink';
export {
  describeCarveraHaltReasons,
  parseCarveraDiagnose,
  type CarveraDiagnoseReport,
} from './carveraDiagnose';
export { createMockCarvera, type MockCarvera } from './carveraMockTransport';
export {
  createWebSerialCarveraTransport,
  type CarveraSerialTransport,
} from './carveraWebSerialTransport';
export {
  CARVERA_AIR_LASER_OFFSET_MM,
  CARVERA_AIR_SWITCHES,
  CARVERA_CONTINUOUS_JOG_KEEPALIVE_MS,
  CARVERA_JOG_STEPS_MM,
  CARVERA_LASER_TEST_POWER,
  CARVERA_MAX_PROBE_FEED,
  CARVERA_PROBE_CYCLES,
  CARVERA_RT,
  buildCarveraProbeMCode,
  buildContinuousJogCommand,
  buildG53MoveCommand,
  buildJogKeepaliveBytes,
  buildLaserCommand,
  buildManualToolChangeCommand,
  buildPowerCommand,
  buildSleepCommand,
  buildStepperCommand,
  buildSwitchCommand,
  buildToolLengthProbeCommand,
  emptyLaserGoggleChecklist,
  isLaserGoggleChecklistComplete,
  type CarveraAxis,
  type CarveraLaserGoggleChecklist,
  type CarveraProbeCycleDef,
  type CarveraProbeMCode,
  type CarveraSwitchDef,
  type CarveraSwitchId,
} from './carveraMotion';
export { CamCarveraControllerPanel, type CarveraControllerTab } from './CamCarveraControllerPanel';
export { md5Hex } from './carveraMd5';
export {
  CARVERA_BEACON_STALE_MS,
  CARVERA_WIFI_IDLE_TIMEOUT_MS,
  CARVERA_WIFI_KEEPALIVE_MS,
  DEFAULT_CARVERA_WS_BRIDGE_URL,
  parseBridgeControlFrame,
  parseCarveraUdpBeacon,
  parseManualWifiEndpoint,
  pruneStaleMachines,
  upsertDiscoveredMachine,
  validateBridgeWsUrl,
  type CarveraBridgeControlEvent,
  type CarveraDiscoveredMachine,
} from './carveraWifiDiscovery';
export {
  createCarveraWsBridgeTransport,
  probeCarveraWsBridge,
  type BridgeWebSocketLike,
  type CarveraBridgeProbeResult,
  type CarveraWsBridgeOptions,
} from './carveraWsBridgeTransport';
export {
  createMockWifiBridge,
  type MockWifiBridge,
  type MockWifiBridgeSession,
} from './carveraMockWifiBridge';
export { escapeCarveraPath, sanitizeSdGcodePath, unescapeCarveraPath } from './carveraProtocol';
export {
  CARVERA_USB_CHUNK_BYTES,
  CARVERA_WIFI_CHUNK_BYTES,
  emptyPlayPresenceChecklist,
  encodeQuickLzFrame,
  isPlayPresenceChecklistComplete,
  parseCarveraSdList,
  selectCarveraChunkBytes,
  uploadCarveraFile,
  uploadMakeraFramed,
  uploadSmoothieXmodem,
  type CarveraPlayPresenceChecklist,
  type CarveraSdFileEntry,
  type CarveraTransferProgress,
  type CarveraTransferResult,
  type CarveraTransferStage,
} from './carveraTransfer';
export {
  XMODEM_128_PAYLOAD_BYTES,
  XMODEM_CAN,
  XMODEM_CRC_C,
  XMODEM_SOH,
  encodeXmodemPacket,
} from './camSerialTransport';
export {
  ISO_THREAD_DEPTH_FACTOR,
  buildThreadMillToolpath,
  computeThreadMillPlan,
  generateThreadMill25d,
  resolveThreadMillParams,
  type CamThreadHelixPlan,
  type CamThreadKind,
  type CamThreadMillParams,
} from './camThreadMill';
export { appendToolpathIrLines } from './gcodeIrPost';
export {
  generateFlowlineFinishing,
  orientGuidePair,
  resamplePolylineByArcLength,
  type FlowlineDirection,
  type FlowlineFinishingInput,
} from './camFlowline';
export {
  deriveStockTopGuides,
  extractFlowlineOptions,
  filterTrianglesByFaceIds,
  pickDefaultFlowlineGuides,
  polylineLengthMm,
  type FlowlineFaceOption,
  type FlowlineGuideOption,
  type FlowlineMeshEdgeGroup,
  type FlowlineMeshFaceGroup,
  type FlowlineMeshWithFaces,
  type FlowlineSourceMesh,
} from './camFlowlineGeometry';
export { type FlowlinePickTarget } from './CamFlowlineFields';
