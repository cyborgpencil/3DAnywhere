import type { AppActionId, PartRailDescriptor } from '@3da/core';

export const BRIDGE_TOOL_ID = 'part.bridge';
export const BRIDGE_ACTION_ID: AppActionId = 'tool.bridge';

/** Eager feature descriptor for the Part rail and command search; UI and logic stay lazy. */
export const BRIDGE_FEATURE_MANIFEST: PartRailDescriptor & {
  readonly icon: 'bridge';
  readonly mode: 'part';
} = {
  id: BRIDGE_TOOL_ID,
  actionId: BRIDGE_ACTION_ID,
  railId: 'bridge',
  label: 'Bridge',
  icon: 'bridge',
  mode: 'part',
  modes: ['model'],
  rail: { group: 'left-part', icon: 'bridge', order: 65 },
  disabledReason: 'Bridge: add two sketch points first',
} as const;
