import type { Vec2Mm } from '@3da/core';

export type HatchOutlineMode = 'keep' | 'remove';
export type HatchLayerTarget = 'same' | 'new';

export type HatchOptions = {
  readonly spacingMm: number;
  readonly angleDeg: number;
  readonly crossHatch: boolean;
  readonly outline: HatchOutlineMode;
  readonly putOn: HatchLayerTarget;
};

export type HatchSegmentMm = {
  readonly startMm: Vec2Mm;
  readonly endMm: Vec2Mm;
};

export type HatchGenerationResult = {
  readonly segments: readonly HatchSegmentMm[];
  readonly totalCount: number;
  readonly exceededCap: boolean;
  readonly effectiveSpacingMm: number;
};

export const HATCH_FLATTEN_TOLERANCE_MM = 0.05;
export const HATCH_DEFAULT_SPACING_MM = 1.5;
export const HATCH_MIN_SPACING_MM = 0.1;
export const HATCH_DEFAULT_ANGLE_DEG = 45;
export const HATCH_MAX_SEGMENTS = 20_000;
export const HATCH_NEW_LAYER_NAME = 'Hatch';
export const HATCH_NEW_LAYER_COLOR = '#ff8a3d';
