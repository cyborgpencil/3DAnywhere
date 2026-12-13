import type {
  AppActionId,
  NodeId,
  PartRailDescriptor,
  PatternAngleMode,
  PatternArrangement,
  PatternBaseAxis,
  PatternCircularCenterMode,
  PatternDistanceMode,
  PatternResultMode,
  PatternTargetKind,
  Vec3,
  Vec3Mm,
} from '@3da/core';

export const PATTERN_TOOL_ID = 'part.pattern';
export const PATTERN_ACTION_ID: AppActionId = 'tool.pattern';
export const PATTERN_DISABLED_REASON = 'Linear pattern: needs a body';
export const MAX_LINEAR_PATTERN_COUNT = 200;
export const MAX_LINEAR_PATTERN_PREVIEW_COUNT = 20;

export type PatternCustomDirection = {
  readonly dir: Vec3;
  readonly label: string;
};

export type PatternCircularPointNormal = {
  readonly originMm: Vec3Mm;
  readonly dir: Vec3;
  readonly label: string;
};

export type PatternDraft = {
  readonly targetKind: PatternTargetKind;
  readonly bodyId: NodeId;
  readonly featureIds: readonly NodeId[];
  readonly arrangement: PatternArrangement;
  readonly axis: PatternBaseAxis;
  readonly flip: boolean;
  readonly customDir: PatternCustomDirection | null;
  readonly count: number;
  readonly distanceMode: PatternDistanceMode;
  readonly distanceMm: number;
  readonly axis2: PatternBaseAxis;
  readonly flip2: boolean;
  readonly customDir2: PatternCustomDirection | null;
  readonly count2: number;
  readonly distanceMode2: PatternDistanceMode;
  readonly distance2Mm: number;
  readonly activeDirSlot: 1 | 2;
  readonly circularAxisKind: 'base' | 'axis-node' | 'point-normal';
  readonly circularBaseAxis: PatternBaseAxis;
  readonly circularAxisId: NodeId;
  readonly circularPointNormal: PatternCircularPointNormal | null;
  readonly circularCenterMode: PatternCircularCenterMode;
  readonly circularFlip: boolean;
  readonly angleMode: PatternAngleMode;
  readonly totalAngleDeg: number;
  readonly result: PatternResultMode;
};

export const PATTERN_FEATURE_MANIFEST: PartRailDescriptor = {
  id: PATTERN_TOOL_ID,
  actionId: PATTERN_ACTION_ID,
  railId: 'pattern',
  label: 'Pattern',
  tooltipLabel: 'Linear pattern',
  modes: ['model'],
  rail: { group: 'left-part', icon: 'pattern', order: 90 },
  disabledReason: PATTERN_DISABLED_REASON,
};
