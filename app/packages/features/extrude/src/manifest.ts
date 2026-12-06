import type { AppActionId, PartRailDescriptor } from '@3da/core';

export const EXTRUDE_TOOL_ID = 'part.extrude';
export const EXTRUDE_ACTION_ID: AppActionId = 'tool.extrude';

/** Eager Extrude descriptor for Part left rail and Command Search. */
export const EXTRUDE_FEATURE_MANIFEST: PartRailDescriptor = {
  id: EXTRUDE_TOOL_ID,
  actionId: EXTRUDE_ACTION_ID,
  railId: 'extrude',
  label: 'Extrude',
  modes: ['model'],
  rail: { group: 'left-part', icon: 'extrude', order: 10 },
  shortcut: 'E',
  key: {
    key: 'e',
    ctrlOrMeta: false,
    shift: false,
    alt: false,
    action: EXTRUDE_ACTION_ID,
    label: 'E',
  },
  disabledReason: 'Extrude: draw a sketch first',
};
