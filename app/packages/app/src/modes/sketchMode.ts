import type { ModeCommandContribution, ModeManifest } from '@3da/core';

export const SKETCH_MODE_COMMANDS: readonly ModeCommandContribution[] = [
  { id: 'tool.line', label: 'Line', shortcut: 'L' },
  { id: 'tool.rect', label: 'Rectangle', shortcut: 'R' },
  { id: 'tool.circle', label: 'Circle', shortcut: 'C' },
  { id: 'tool.arc', label: 'Arc', shortcut: 'A' },
  { id: 'tool.polygon', label: 'Polygon' },
  { id: 'tool.ellipse', label: 'Ellipse' },
  { id: 'tool.spline', label: 'Spline', shortcut: 'S' },
  { id: 'tool.node', label: 'Node', shortcut: 'N' },
  { id: 'tool.dimension', label: 'Dimension', shortcut: 'D' },
  { id: 'tool.project', label: 'Project', shortcut: 'Shift+P' },
  { id: 'tool.break-link', label: 'Break link' },
  { id: 'tool.offset', label: 'Offset' },
  { id: 'tool.trim', label: 'Trim', shortcut: 'T' },
  { id: 'tool.mirror', label: 'Mirror' },
  { id: 'tool.hatch', label: 'Hatch fill' },
  { id: 'tool.strokeOutline', label: 'Stroke to outline' },
  { id: 'tool.combineRegions', label: 'Combine regions' },
];

/** Sketch mode declarative manifest (eager metadata; runtime loads lazily). */
export const SKETCH_MODE_MANIFEST: ModeManifest = {
  id: 'sketch',
  label: 'Sketch',
  shortcut: 'Alt+1',
  digit: 'Digit1',
  order: 1,
  enabled: true,
  ownObjectTypes: ['sketch'],
  ghostableObjectTypes: ['body'],
  commands: SKETCH_MODE_COMMANDS,
  keys: [],
  panelTools: ['offset', 'hatch', 'stroke-outline', 'combine-regions', 'project'],
};

/** Lazily loads the Sketch mode module chunk on demand. */
export async function loadSketchModeModule() {
  const mod = await import('./sketchModeRuntime');
  return mod.sketchModeModule;
}
