import type { Vec3, Vec3Mm } from './types';

export type HoleType =
  'simple' | 'counterbore' | 'countersink' | 'counterdrill' | 'threaded' | 'external-thread';

export type HoleThreadEntryMode = 'none' | 'chamfer' | 'countersink';

export type HoleCylinderAxisSpec = {
  readonly originMm: Vec3Mm;
  readonly axis: Vec3;
  readonly radiusMm: number;
  readonly lengthMm: number;
};

export type HoleThreadSpec = {
  readonly system: 'metric' | 'sae' | 'tr' | 'acme' | 'custom';
  readonly sizeLabel: string;
  readonly threadSeries?: 'coarse' | 'fine' | undefined;
  readonly fitPreset: 'tight' | 'snug' | 'standard' | 'loose' | 'very-loose' | 'custom';
  readonly radialClearanceMm: number;
  readonly matesWithMetal: boolean;
  readonly crestTruncationMm: number;
  readonly rootClearanceMm: number;
  readonly firstTurnChamfer: boolean;
  readonly entryMode: HoleThreadEntryMode;
  readonly standard: 'iso' | 'unified' | 'tr' | 'acme' | 'custom';
  readonly majorDiaMm: number;
  readonly minorDiaMm: number;
  readonly pitchMm: number;
  readonly leadMm: number;
  readonly starts: number;
  readonly leftHand: boolean;
  readonly flankAngleDeg: number;
  readonly crestFlatMm: number;
  readonly rootFlatMm: number;
  readonly cylinderAxis?: HoleCylinderAxisSpec | undefined;
};

export type HoleDepth = 'through' | number;
