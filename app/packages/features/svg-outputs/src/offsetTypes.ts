import type { Vec2Mm } from '@3da/core';

export type OffsetSide = 'outside' | 'inside';
export type OffsetCorners = 'round' | 'sharp';
export type OffsetOriginalMode = 'keep' | 'remove';
export type OffsetLayerTarget = 'same' | 'new';

export type OffsetOptions = {
  readonly distanceMm: number;
  readonly side: OffsetSide;
  readonly corners: OffsetCorners;
  readonly original: OffsetOriginalMode;
  readonly putOn: OffsetLayerTarget;
};

export type OffsetGenerationResult = {
  readonly loops: readonly (readonly Vec2Mm[])[];
  readonly segmentCount: number;
  readonly exceededCap: boolean;
  readonly isEmpty: boolean;
  readonly effectiveDistanceMm: number;
};

export const OFFSET_DEFAULT_DISTANCE_MM = 1.0;
export const OFFSET_MIN_DISTANCE_MM = 0.01;
export const OFFSET_MAX_DISTANCE_MM = 100;
export const OFFSET_FLATTEN_TOLERANCE_MM = 0.01;
export const OFFSET_MITER_LIMIT = 3;
export const OFFSET_MAX_SEGMENTS = 20_000;
export const OFFSET_NEW_LAYER_NAME = 'Offset';
export const OFFSET_NEW_LAYER_COLOR = '#e5534b';
