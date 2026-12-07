import type {
  AppActionId,
  NodeId,
  PartRailDescriptor,
  PatternBaseAxis,
  PatternDistanceMode,
  PatternResultMode,
  Vec3,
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

export type PatternDraft = {
  readonly bodyId: NodeId;
  readonly axis: PatternBaseAxis;
  readonly flip: boolean;
  readonly customDir: PatternCustomDirection | null;
  readonly count: number;
  readonly distanceMode: PatternDistanceMode;
  readonly distanceMm: number;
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
