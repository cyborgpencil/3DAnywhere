import type {
  AppActionId,
  BasePlaneName,
  FacePlaneSource,
  NodeId,
  PartRailDescriptor,
  SplitKeep,
} from '@3da/core';

export const SPLIT_TOOL_ID = 'split.body';
export const SPLIT_ACTION_ID: AppActionId = 'tool.split';
export const SPLIT_SHORTCUT = 'X';
export const SPLIT_DISABLED_REASON = 'Split body: needs a body';

export type SplitToolKind = 'plane' | 'face' | 'sketch' | 'body';

export type SplitDraft = {
  readonly bodyId: NodeId;
  readonly toolKind: SplitToolKind;
  readonly plane: BasePlaneName;
  readonly face: FacePlaneSource | null;
  readonly faceLabel: string | null;
  readonly sketchId: NodeId | null;
  readonly toolBodyId: NodeId | null;
  readonly offsetMm: number;
  readonly tiltUDeg: number;
  readonly tiltVDeg: number;
  readonly keep: SplitKeep;
};

export type SplitToolDescriptor = {
  readonly id: typeof SPLIT_TOOL_ID;
  readonly actionId: typeof SPLIT_ACTION_ID;
  readonly label: 'Split body';
  readonly shortLabel: 'Split';
  readonly shortcut: typeof SPLIT_SHORTCUT;
  readonly modes: readonly ['model'];
  readonly rail: {
    readonly group: 'left-part';
    readonly icon: 'split';
    readonly after: 'boolean';
  };
  readonly disabledReason: typeof SPLIT_DISABLED_REASON;
};

/** Eager Split body manifest (no UI, command, or kernel code). */
export const SPLIT_TOOL_DESCRIPTOR: SplitToolDescriptor = {
  id: SPLIT_TOOL_ID,
  actionId: SPLIT_ACTION_ID,
  label: 'Split body',
  shortLabel: 'Split',
  shortcut: SPLIT_SHORTCUT,
  modes: ['model'],
  rail: { group: 'left-part', icon: 'split', after: 'boolean' },
  disabledReason: SPLIT_DISABLED_REASON,
};

export const SPLIT_FEATURE_MANIFEST: PartRailDescriptor = {
  id: SPLIT_TOOL_ID,
  actionId: SPLIT_ACTION_ID,
  railId: 'split',
  label: 'Split',
  tooltipLabel: 'Split body',
  modes: ['model'],
  rail: { group: 'left-part', icon: 'split', order: 70 },
  shortcut: SPLIT_SHORTCUT,
  key: {
    key: 'x',
    ctrlOrMeta: false,
    shift: false,
    alt: false,
    action: SPLIT_ACTION_ID,
    label: SPLIT_SHORTCUT,
  },
  disabledReason: SPLIT_DISABLED_REASON,
};
