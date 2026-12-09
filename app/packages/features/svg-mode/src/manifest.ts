import type { ModeCommandContribution } from '@3da/core';

export const SVG_MODE_COMMAND_ENTRIES: readonly ModeCommandContribution[] = [
  { id: 'tool.offset', label: 'Offset' },
  { id: 'tool.hatch', label: 'Hatch fill' },
  { id: 'tool.strokeOutline', label: 'Stroke to outline' },
  { id: 'tool.combineRegions', label: 'Combine regions' },
  { id: 'tool.traceImage', label: 'Trace image' },
  { id: 'tool.svgExtrude', label: 'Extrude SVG regions' },
  { id: 'machine.export', label: 'Export for machine…' },
];
