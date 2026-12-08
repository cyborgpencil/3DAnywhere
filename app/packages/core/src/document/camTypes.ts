import type { NodeId } from './ids';
import type { Vec3Mm } from './types';

export type CamPostFlavor = 'carvera-air' | 'grbl' | 'linuxcnc';

export type CamToolKind = 'flat' | 'ball' | 'vbit' | 'drill';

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
};

export type CamWcsOrigin = 'stock-top-center' | 'stock-top-front-left' | 'part-origin';

export type CamStockSetup = {
  readonly mode: 'bbox-margin' | 'fixed';
  readonly marginXyMm: number;
  readonly marginZTopMm: number;
  readonly marginZBottomMm: number;
  readonly fixedSizeMm?: Vec3Mm | undefined;
  readonly wcsOrigin: CamWcsOrigin;
  readonly wcsCode: 'G54' | 'G55' | 'G56';
  readonly machine: CamPostFlavor;
  readonly safeZMm: number;
};

export type CamOperationKind =
  'parallel-finishing' | 'waterline-finishing' | 'pocket-roughing' | 'drilling' | 'contour-3d';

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
};

export type CamStockMesh = {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
};

export type CamProjectData = {
  readonly setup: CamStockSetup;
  readonly tools: readonly CamTool[];
  readonly operations: readonly CamOperation[];
};
