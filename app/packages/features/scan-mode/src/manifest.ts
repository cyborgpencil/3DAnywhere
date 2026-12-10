import type { ModeCommandContribution } from '@3da/core';

export const SCAN_MODE_COMMAND_ENTRIES: readonly ModeCommandContribution[] = [
  { id: 'tool.scanImport', label: 'Import Scan (PLY/OBJ/XYZ)' },
  { id: 'tool.scanCrop', label: 'Crop Scan Box' },
  { id: 'tool.scanClean', label: 'Clean Scan Outliers' },
  { id: 'tool.scanDecimate', label: 'Decimate Scan' },
  { id: 'tool.scanRemesh', label: 'Isotropic Remesh Scan' },
  { id: 'tool.scanReconstruct', label: 'Reconstruct Surface Mesh' },
  { id: 'tool.scanSlice', label: 'Section Slice to Sketch' },
  { id: 'tool.scanToMesh', label: 'Convert Scan to Mesh (.stl/.3mf)' },
];
