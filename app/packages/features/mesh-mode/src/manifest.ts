import type { ModeCommandContribution } from '@3da/core';

export const MESH_MODE_COMMAND_ENTRIES: readonly ModeCommandContribution[] = [
  { id: 'tool.meshAdd', label: 'Add Mesh Primitive', shortcut: 'Shift+A' },
  { id: 'tool.meshExtrude', label: 'Extrude Mesh Faces', shortcut: 'E' },
  { id: 'tool.meshSubdivide', label: 'Subdivide Mesh' },
  { id: 'tool.meshMerge', label: 'Merge Mesh Vertices', shortcut: 'Alt+M' },
  { id: 'tool.meshDelete', label: 'Delete Mesh Elements', shortcut: 'X' },
  { id: 'tool.meshBoolean', label: 'Mesh Boolean' },
  { id: 'tool.meshRelief', label: 'Create 3D Relief from Depth Map' },
  { id: 'tool.meshConvert', label: 'Convert Solid to Editable Mesh' },
];
