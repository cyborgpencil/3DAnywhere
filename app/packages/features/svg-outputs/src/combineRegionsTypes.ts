import type { Vec2Mm } from '@3da/core';

export type CombineOperation = 'union' | 'subtract' | 'intersect';
export type CombineOriginalMode = 'keep' | 'remove';
export type CombineLayerTarget = 'same' | 'new';

export type CombineRegionsOptions = {
  readonly operation: CombineOperation;
  readonly original: CombineOriginalMode;
  readonly putOn: CombineLayerTarget;
};

export type CombineRegionsResult = {
  readonly loops: readonly (readonly Vec2Mm[])[];
  readonly segmentCount: number;
  readonly exceededCap: boolean;
  readonly isEmpty: boolean;
};

export const COMBINE_FLATTEN_TOLERANCE_MM = 0.01;
export const COMBINE_MAX_SEGMENTS = 20_000;
export const COMBINE_NEW_LAYER_NAME = 'Combined';
export const COMBINE_NEW_LAYER_COLOR = '#e5534b';
