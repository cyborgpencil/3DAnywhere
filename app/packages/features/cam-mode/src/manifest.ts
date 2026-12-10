import type { ModeRailToolDescriptor } from '@3da/core';

/** Left-rail tool descriptors for full CAM Mode (`C18`–`C21`). */
export const CAM_MODE_RAIL_DESCRIPTORS: readonly ModeRailToolDescriptor[] = [
  { id: 'setup', label: 'Setup', icon: 'cube', order: 10, shortcut: 'W' },
  { id: 'tools', label: 'Tools', icon: 'settings', order: 20, shortcut: 'T' },
  { id: 'ops25d', label: '2.5D', icon: 'rect', order: 22, shortcut: '2' },
  { id: 'roughing', label: 'Roughing', icon: 'boolean', order: 25, shortcut: 'R' },
  { id: 'finishing', label: 'Finishing', icon: 'layers', order: 30, shortcut: 'F' },
  { id: 'drilling', label: 'Drilling', icon: 'hole', order: 35, shortcut: 'D' },
  { id: 'simulate', label: 'Simulate', icon: 'eye', order: 38, shortcut: 'M' },
  { id: 'ops', label: 'Ops', icon: 'features', order: 39, shortcut: 'O' },
  { id: 'laser', label: 'Laser', icon: 'pattern', order: 39.5, shortcut: 'L' },
  { id: 'controller', label: 'Air Ctrl', icon: 'cube', order: 39.8, shortcut: 'K' },
  { id: 'post', label: 'Post .nc', icon: 'folder', order: 40, shortcut: 'P' },
];
