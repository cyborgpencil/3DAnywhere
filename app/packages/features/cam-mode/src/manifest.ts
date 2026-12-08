import type { ModeRailToolDescriptor } from '@3da/core';

/** Left-rail tool descriptors for CAM Mode (Batch 4A: Setup, Tool Library, 3D Finishing, Post). */
export const CAM_MODE_RAIL_DESCRIPTORS: readonly ModeRailToolDescriptor[] = [
  {
    id: 'setup',
    label: 'Setup',
    icon: 'cube',
    order: 10,
    shortcut: 'W',
  },
  {
    id: 'tools',
    label: 'Tools',
    icon: 'settings',
    order: 20,
    shortcut: 'T',
  },
  {
    id: 'finishing',
    label: 'Finishing',
    icon: 'layers',
    order: 30,
    shortcut: 'F',
  },
  {
    id: 'post',
    label: 'Post .nc',
    icon: 'folder',
    order: 40,
    shortcut: 'P',
  },
];
