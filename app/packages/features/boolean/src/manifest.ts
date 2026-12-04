import type { AppActionId, AppMode, IconId } from '@3da/core';

export const BOOLEAN_TOOL_ID = 'part.boolean';
export const BOOLEAN_ACTION_ID: AppActionId = 'tool.boolean';

export type PartFeatureManifest = {
  readonly id: string;
  readonly label: string;
  readonly modes: readonly AppMode[];
  readonly rail: {
    readonly group: 'left-lower';
    readonly icon: IconId;
    readonly order: number;
  };
  readonly key: {
    readonly key: string;
    readonly ctrlOrMeta: boolean;
    readonly shift: boolean;
    readonly alt: boolean;
    readonly action: AppActionId;
    readonly label: string;
  };
  readonly disabledReason: string;
};

/** Eager metadata for the solid Boolean tool (UI & apply logic live in the lazy session chunk). */
export const BOOLEAN_FEATURE_MANIFEST: PartFeatureManifest = {
  id: BOOLEAN_TOOL_ID,
  label: 'Boolean',
  modes: ['model'],
  rail: { group: 'left-lower', icon: 'boolean', order: 60 },
  key: {
    key: 'b',
    ctrlOrMeta: false,
    shift: false,
    alt: false,
    action: BOOLEAN_ACTION_ID,
    label: 'B',
  },
  disabledReason: 'Boolean: needs two bodies',
};
