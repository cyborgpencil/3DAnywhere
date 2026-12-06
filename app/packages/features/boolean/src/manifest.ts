import type { AppActionId, PartRailDescriptor, PartRailKeyBinding } from '@3da/core';

export const BOOLEAN_TOOL_ID = 'part.boolean';
export const BOOLEAN_ACTION_ID: AppActionId = 'tool.boolean';

export type PartFeatureManifest = PartRailDescriptor & {
  readonly key: PartRailKeyBinding;
};

/** Eager metadata for the solid Boolean tool (UI & apply logic live in the lazy session chunk). */
export const BOOLEAN_FEATURE_MANIFEST: PartFeatureManifest = {
  id: BOOLEAN_TOOL_ID,
  actionId: BOOLEAN_ACTION_ID,
  railId: 'boolean',
  label: 'Boolean',
  modes: ['model'],
  rail: { group: 'left-part', icon: 'boolean', order: 60 },
  shortcut: 'B',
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
