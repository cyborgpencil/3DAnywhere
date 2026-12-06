import type { AppActionId, IconId, PartRailDescriptor } from '@3da/core';

export const REVOLVE_TOOL_ID = 'part.revolve';
export const REVOLVE_ACTION_ID: AppActionId = 'tool.revolve';

export type RevolveToolDescriptor = {
  readonly id: typeof REVOLVE_TOOL_ID;
  readonly actionId: typeof REVOLVE_ACTION_ID;
  readonly label: string;
  readonly icon: IconId;
};

/** Eager Revolve descriptor for rails and Command Search (no key binding; R stays Rectangle). */
export const REVOLVE_TOOL_DESCRIPTOR: RevolveToolDescriptor = {
  id: REVOLVE_TOOL_ID,
  actionId: REVOLVE_ACTION_ID,
  label: 'Revolve',
  icon: 'revolve',
};

export const REVOLVE_FEATURE_MANIFEST: PartRailDescriptor = {
  id: REVOLVE_TOOL_ID,
  actionId: REVOLVE_ACTION_ID,
  railId: 'revolve',
  label: 'Revolve',
  modes: ['model'],
  rail: { group: 'left-part', icon: 'revolve', order: 20 },
  disabledReason: 'Revolve: draw a closed sketch first',
};
