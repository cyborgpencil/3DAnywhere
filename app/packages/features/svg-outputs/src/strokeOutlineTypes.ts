import type { NodeId, Vec2Mm } from '@3da/core';

export type StrokeJoinStyle = 'round' | 'miter' | 'bevel';
export type StrokeCapStyle = 'butt' | 'round' | 'square';
export type StrokeOriginalMode = 'keep' | 'remove';
export type StrokeLayerTarget = 'same' | 'new';

export type StrokeOutlineOptions = {
  readonly widthMm: number;
  readonly join: StrokeJoinStyle;
  readonly caps: StrokeCapStyle;
  readonly original: StrokeOriginalMode;
  readonly putOn: StrokeLayerTarget;
};

export type SketchPathChain = {
  readonly id: string;
  readonly entityIds: readonly NodeId[];
  readonly pointsMm: readonly Vec2Mm[];
  readonly closed: boolean;
  readonly layerId: NodeId;
};

export type StrokeOutlineChainResult = {
  readonly chainId: string;
  readonly layerId: NodeId;
  readonly loops: readonly (readonly Vec2Mm[])[];
};

export type StrokeOutlineGenerationResult = {
  readonly chainResults: readonly StrokeOutlineChainResult[];
  readonly loops: readonly (readonly Vec2Mm[])[];
  readonly segmentCount: number;
  readonly exceededCap: boolean;
  readonly effectiveWidthMm: number;
};

export const STROKE_FLATTEN_TOLERANCE_MM = 0.01;
export const STROKE_JOIN_TOLERANCE_MM = 0.01;
export const STROKE_DEFAULT_WIDTH_MM = 1.0;
export const STROKE_MIN_WIDTH_MM = 0.05;
export const STROKE_MITER_LIMIT = 2;
export const STROKE_MAX_SEGMENTS = 20_000;
export const STROKE_NEW_LAYER_NAME = 'Outline';
export const STROKE_NEW_LAYER_COLOR = '#e5534b';
