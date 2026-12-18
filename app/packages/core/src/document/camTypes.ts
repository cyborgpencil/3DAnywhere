import type { NodeId } from './ids';
import type { Vec3Mm } from './types';

export type CamPostFlavor =
  | 'carvera-air'
  | 'grbl'
  | 'smoothie'
  | 'linuxcnc'
  | 'xtool-d1-pro'
  | 'xtool-d1-pro-ext'
  | 'diode-laser-grbl';

export type CamToolKind =
  'flat' | 'ball' | 'bull' | 'vbit' | 'engrave' | 'drill' | 'chamfer' | 'tapered' | 'thread';

export type CamToolHolder = {
  readonly type?: string | undefined;
  readonly colletMm?: number | undefined;
  readonly collarMm?: number | undefined;
  readonly diameterMm?: number | undefined;
  readonly lengthMm?: number | undefined;
  readonly gaugeLengthMm?: number | undefined;
};

export type CamToolMaterialFeeds = {
  readonly rpm: number;
  readonly feedXyMmMin: number;
  readonly plungeMmMin: number;
  readonly rampMmMin?: number | undefined;
  readonly stepdownMm: number;
  readonly stepoverMm: number;
  readonly finishLeaveMm?: number | undefined;
};

export type CamTool = {
  readonly id: NodeId;
  readonly name: string;
  readonly kind: CamToolKind;
  readonly toolNumber: number;
  readonly diameterMm: number;
  readonly fluteLengthMm: number;
  readonly tipAngleDeg?: number | undefined;
  readonly flutes: number;
  readonly spindleRpm: number;
  readonly feedMmMin: number;
  readonly plungeMmMin: number;
  readonly cornerRadiusMm?: number | undefined;
  readonly overallLengthMm?: number | undefined;
  readonly stickOutMm?: number | undefined;
  readonly shankDiameterMm?: number | undefined;
  readonly tipDiameterMm?: number | undefined;
  readonly material?: string | undefined;
  readonly holder?: CamToolHolder | undefined;
  readonly coolant?: string | undefined;
  readonly tloMm?: number | undefined;
  readonly group?: string | undefined;
  readonly enabled?: boolean | undefined;
  readonly taperAngleDeg?: number | undefined;
  readonly perMaterial?: Readonly<Record<string, CamToolMaterialFeeds>> | undefined;
  readonly notes?: string | undefined;
  readonly source?: string | undefined;
};

export type CamWcsCode =
  'G54' | 'G55' | 'G56' | 'G57' | 'G58' | 'G59' | 'G59.1' | 'G59.2' | 'G59.3';

export type CamWcsOrigin =
  | 'stock-top-center'
  | 'stock-top-front-left'
  | 'stock-top-front-right'
  | 'stock-top-back-left'
  | 'stock-top-back-right'
  | 'stock-bottom-center'
  | 'stock-bottom-front-left'
  | 'stock-bottom-front-right'
  | 'stock-bottom-back-left'
  | 'stock-bottom-back-right'
  | 'part-origin'
  | 'smw-anchor-1'
  | 'smw-anchor-2';

export type CamStockSetup = {
  readonly mode: 'bbox-margin' | 'fixed';
  readonly marginXyMm: number;
  readonly marginZTopMm: number;
  readonly marginZBottomMm: number;
  readonly fixedSizeMm?: Vec3Mm | undefined;
  readonly wcsOrigin: CamWcsOrigin;
  readonly wcsCode: CamWcsCode;
  readonly machine: CamPostFlavor;
  readonly safeZMm: number;
  readonly stockShape?: 'box' | 'cylinder' | undefined;
  readonly cylinderDiameterMm?: number | undefined;
  readonly cylinderLengthMm?: number | undefined;
  readonly chuckKeepOutMm?: number | undefined;
  readonly tailstockEnabled?: boolean | undefined;
  readonly tailstockKeepOutMm?: number | undefined;
  readonly squareRotaryBlank?: boolean | undefined;
};

export type CamOperationKind =
  | 'parallel-finishing'
  | 'waterline-finishing'
  | 'scallop-finishing'
  | 'pencil-finishing'
  | 'steep-shallow-finishing'
  | 'flowline-finishing'
  | 'pocket-roughing'
  | 'drilling'
  | 'contour-3d'
  | '3d-relief'
  | 'facing'
  | 'contour-2d'
  | 'pocket-2d'
  | 'adaptive-2d'
  | 'rest-2d'
  | 'chamfer-2d'
  | 'engrave'
  | 'v-carve'
  | 'pcb-isolation'
  | 'rotary-indexed'
  | 'rotary-wrap'
  | 'probe-macro'
  | 'laser-vector'
  | 'laser-image'
  | 'thread-mill'
  | 'custom-gcode';

export type CamProbeMacroKind =
  'z-probe' | 'corner-xyz' | 'bore-pocket' | 'boss-block' | 'auto-level' | 'rotary-level';

export type CamOperation = {
  readonly id: NodeId;
  readonly name: string;
  readonly suppressed: boolean;
  readonly kind: CamOperationKind;
  readonly toolId: NodeId;
  readonly targetBodyIds: readonly NodeId[];
  readonly stepoverMm: number;
  readonly stepdownMm: number;
  readonly stockToLeaveMm: number;
  readonly climb: boolean;
  readonly rampLeadIn: boolean;
  readonly angleDeg?: number | undefined;
  readonly drillDepthMm?: number | undefined;
  readonly peckDepthMm?: number | undefined;
  readonly setupId?: NodeId | undefined;
  readonly customGcode?: string | undefined;
  readonly side?: 'inside' | 'outside' | 'on' | undefined;
  readonly cutDepthMm?: number | undefined;
  readonly startZMm?: number | undefined;
  readonly tabsEnabled?: boolean | undefined;
  readonly tabCount?: number | undefined;
  readonly tabWidthMm?: number | undefined;
  readonly tabHeightMm?: number | undefined;
  readonly pocketStrategy?: 'offset-in' | 'offset-out' | 'raster' | undefined;
  readonly leadInArcMm?: number | undefined;
  readonly rampAngleDeg?: number | undefined;
  readonly drillCycle?: 'G81' | 'G82' | 'G83' | 'G73' | undefined;
  readonly dwellSec?: number | undefined;
  readonly targetSketchIds?: readonly NodeId[] | undefined;
  readonly optimalLoadPct?: number | undefined;
  readonly restPriorToolDiaMm?: number | undefined;
  readonly chamferWidthMm?: number | undefined;
  readonly chamferBottomClearanceMm?: number | undefined;
  readonly reliefMaxDepthMm?: number | undefined;
  readonly roughingStrategy?: 'raster' | 'z-level' | undefined;
  readonly steepShallowDeg?: number | undefined;
  readonly scallopCuspMm?: number | undefined;
  readonly flowlineFaceIds?: readonly number[] | undefined;
  readonly flowlineGuideAId?: string | undefined;
  readonly flowlineGuideBId?: string | undefined;
  readonly flowlineDirection?: 'along' | 'across' | undefined;
  readonly rotaryMode?: '3plus1' | 'wrap-g93' | undefined;
  readonly indexAnglesDeg?: readonly number[] | undefined;
  readonly rotaryStartDeg?: number | undefined;
  readonly rotaryEndDeg?: number | undefined;
  readonly rotaryShrinkA?: boolean | undefined;
  readonly rotaryPassKind?: 'rough' | 'finish' | undefined;
  readonly probeMacroKind?: CamProbeMacroKind | undefined;
  readonly probeToolMode?: 'wired-z' | '3d-probe' | undefined;
  readonly laserMode?: 'line' | 'fill' | 'offset-fill' | 'grayscale' | 'halftone' | undefined;
  readonly laserPowerPct?: number | undefined;
  readonly laserSpeedMmMin?: number | undefined;
  readonly laserPasses?: number | undefined;
  readonly laserZStepMm?: number | undefined;
  readonly laserKerfMm?: number | undefined;
  readonly laserLineIntervalMm?: number | undefined;
  readonly laserDpi?: number | undefined;
  readonly laserDither?: 'floyd-steinberg' | 'bayer' | undefined;
  readonly laserPowerMode?: 'm4' | 'm3' | undefined;
  readonly threadKind?: 'internal' | 'external' | undefined;
  readonly threadMajorDiaMm?: number | undefined;
  readonly threadPitchMm?: number | undefined;
  readonly threadDepthMm?: number | undefined;
  readonly threadEndZMm?: number | undefined;
  readonly threadPasses?: number | undefined;
  readonly threadCenterXMm?: number | undefined;
  readonly threadCenterYMm?: number | undefined;
  readonly pcbTraceWidthMm?: number | undefined;
  readonly pcbIsolationPasses?: number | undefined;
  readonly pcbIsolationClearanceMm?: number | undefined;
  readonly geometryHash?: string | undefined;
};

export type CamMaterialCategory = 'wood' | 'plastic' | 'aluminum' | 'steel';

export type CamMaterialRecord = {
  readonly id: string;
  readonly name: string;
  readonly category: CamMaterialCategory;
  readonly hardnessClass: string;
  readonly warning?: string | undefined;
  readonly colorHex?: string | undefined;
};

export type CamFixturePresetId = 'none' | 'smw-plate' | 'hobby-mod-vise' | 'smw-and-vise';

export type CamPlateGridKind = 'inch-quarter-20' | 'metric-m6';

export type CamSetupRecord = {
  readonly id: NodeId;
  readonly name: string;
  readonly setup: CamStockSetup;
  readonly materialId?: string | undefined;
  readonly fixturePreset?: CamFixturePresetId | undefined;
  readonly flipped?: boolean | undefined;
  readonly flipAxis?: 'x' | 'y' | undefined;
  readonly operationIds: readonly NodeId[];
  readonly operations?: readonly CamOperation[] | undefined;
  readonly clamps?: string | undefined;
  readonly notes?: string | undefined;
  readonly workOffsetMm?: Vec3Mm | undefined;
  readonly showPlateGrid?: boolean | undefined;
  readonly plateGridKind?: CamPlateGridKind | undefined;
  readonly builtIn?: boolean | undefined;
  readonly autoPreserved?: boolean | undefined;
  readonly updatedAtIso?: string | undefined;
};

export type CamStockBox = {
  readonly min: Vec3Mm;
  readonly max: Vec3Mm;
  readonly wcsOriginMm: Vec3Mm;
};

export type CamToolpathSegmentKind = 'rapid' | 'feed' | 'plunge';

export type CamToolpathSegment = {
  readonly start: Vec3Mm;
  readonly end: Vec3Mm;
  readonly kind: CamToolpathSegmentKind;
  readonly aDeg?: number | undefined;
  readonly feedMode?: 'G93' | 'G94' | undefined;
  readonly inverseTimeFeed?: number | undefined;
  readonly laserPowerS?: number | undefined;
};

export type CamStockMesh = {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
};

export type CamProjectData = {
  readonly setup: CamStockSetup;
  readonly tools: readonly CamTool[];
  readonly operations: readonly CamOperation[];
  readonly setups?: readonly CamSetupRecord[] | undefined;
  readonly activeSetupId?: NodeId | undefined;
  readonly materials?: readonly CamMaterialRecord[] | undefined;
  readonly machineProfileId?: CamPostFlavor | undefined;
};
