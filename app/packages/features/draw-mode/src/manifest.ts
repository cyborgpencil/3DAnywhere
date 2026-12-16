import type { ModeCommandContribution } from '@3da/core';

/** Command search contributions owned by unified Draw Mode (`drawMode: true`). */
export const DRAW_MODE_COMMAND_ENTRIES: readonly ModeCommandContribution[] = [
  { id: 'draw.document', label: 'SVG Document settings' },
  { id: 'draw.layers', label: '2D Layers' },
  { id: 'draw.toMesh', label: 'Convert sketch to Mesh' },
];
