import type { PartRailDescriptor } from '@3da/core';

/** Part rail manifest for Shell (`C28`, `solid-12-shell-panel`), replacing the placeholder. */
export const SHELL_FEATURE_MANIFEST: PartRailDescriptor = {
  id: 'solid-tools.shell',
  actionId: 'tool.shell',
  railId: 'shell',
  label: 'Shell',
  tooltipLabel: 'Shell',
  modes: ['model'],
  rail: { group: 'left-part', icon: 'shell', order: 80 },
  disabledReason: 'Create a solid body first',
};

/** Part `More ▸` flyout + Command Search entries for C28-C30 & C32. */
export const PART_MORE_DESCRIPTORS: readonly PartRailDescriptor[] = [
  {
    id: 'solid-tools.draft',
    actionId: 'tool.draft',
    railId: 'draft',
    label: 'Draft',
    tooltipLabel: 'Draft faces',
    modes: ['model'],
    rail: { group: 'left-part', icon: 'draft', order: 81 },
    disabledReason: 'Create a solid body first',
  },
  {
    id: 'solid-tools.sweep',
    actionId: 'tool.sweep',
    railId: 'sweep',
    label: 'Sweep',
    tooltipLabel: 'Sweep profile along path',
    modes: ['model'],
    rail: { group: 'left-part', icon: 'sweep', order: 82 },
    disabledReason: 'Needs a closed profile sketch and a path sketch',
  },
  {
    id: 'solid-tools.loft',
    actionId: 'tool.loft',
    railId: 'loft',
    label: 'Loft',
    tooltipLabel: 'Loft between sketches',
    modes: ['model'],
    rail: { group: 'left-part', icon: 'loft', order: 83 },
    disabledReason: 'Needs at least two closed sketches',
  },
  {
    id: 'solid-tools.circularPattern',
    actionId: 'tool.circularPattern',
    railId: 'circularPattern',
    label: 'Circular pattern',
    tooltipLabel: 'Circular pattern',
    modes: ['model'],
    rail: { group: 'left-part', icon: 'pattern', order: 84 },
    disabledReason: 'Create a solid body first',
  },
  {
    id: 'solid-tools.mirrorBody',
    actionId: 'tool.mirrorBody',
    railId: 'mirrorBody',
    label: 'Mirror body',
    tooltipLabel: 'Mirror body across plane',
    modes: ['model'],
    rail: { group: 'left-part', icon: 'mirror', order: 85 },
    disabledReason: 'Create a solid body first',
  },
  {
    id: 'solid-tools.directEdit',
    actionId: 'tool.directEdit',
    railId: 'directEdit',
    label: 'Push / Pull',
    tooltipLabel: 'Push / Pull / Move face',
    modes: ['model'],
    rail: { group: 'left-part', icon: 'extrude', order: 86 },
    disabledReason: 'Select a planar face first',
  },
];
