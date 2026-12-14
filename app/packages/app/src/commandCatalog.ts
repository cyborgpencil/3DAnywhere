import { isFeatureEnabled } from '@3da/core';
import { MODE_REGISTRY, collectModeCommands } from './modes/registry';
import { PART_MODE_COMMANDS } from './modes/partMode';
import { PROJECT_IMAGES_MANIFEST } from '../../features/project-images/src/manifest';
import {
  BOLT_MANIFEST,
  NUT_MANIFEST,
  PARAM_ADDON_MANIFEST,
} from '../../features/param-addon/src/manifest';

export type CommandEntry = {
  readonly id: string;
  readonly label: string;
  readonly shortcut?: string | undefined;
};

const CORE_COMMAND_CATALOG: readonly CommandEntry[] = [
  { id: 'tool.line', label: 'Line', shortcut: 'L' },
  { id: 'tool.rect', label: 'Rectangle', shortcut: 'R' },
  { id: 'tool.circle', label: 'Circle', shortcut: 'C' },
  { id: 'tool.arc', label: 'Arc', shortcut: 'A' },
  { id: 'tool.polygon', label: 'Polygon' },
  { id: 'tool.ellipse', label: 'Ellipse' },
  { id: 'tool.spline', label: 'Spline', shortcut: 'S' },
  { id: 'tool.dimension', label: 'Dimension', shortcut: 'D' },
  ...PART_MODE_COMMANDS,
  { id: 'tool.move', label: 'Move', shortcut: 'G' },
  { id: 'tool.project', label: 'Project', shortcut: 'Shift+P' },
  { id: 'tool.break-link', label: 'Break link' },
  { id: 'tool.offset', label: 'Offset' },
  { id: 'tool.trim', label: 'Trim', shortcut: 'T' },
  { id: 'tool.mirror', label: 'Mirror' },
  { id: 'tool.hatch', label: 'Hatch fill' },
  { id: 'tool.strokeOutline', label: 'Stroke to outline' },
  { id: 'tool.combineRegions', label: 'Combine regions' },

  { id: 'sketch.newOnFace', label: 'New sketch on face', shortcut: 'S' },
  ...(isFeatureEnabled('sketch3d')
    ? [{ id: 'sketch.new3d' as const, label: 'New 3D sketch' }]
    : []),
  { id: 'sketch.changePlane', label: 'Change sketch plane' },
  { id: 'tool.measure', label: 'Measure', shortcut: 'M' },
  { id: 'sketch.construct', label: 'Toggle construction', shortcut: 'K' },
  { id: 'tool.addPlane', label: 'Add plane' },
  { id: 'tool.addAxis', label: 'Add axis' },
  { id: 'tool.addPoint', label: 'Add point' },
  ...(isFeatureEnabled('paramAddon')
    ? [
        { id: PARAM_ADDON_MANIFEST.actionId, label: PARAM_ADDON_MANIFEST.label },
        { id: BOLT_MANIFEST.actionId, label: BOLT_MANIFEST.label },
        { id: NUT_MANIFEST.actionId, label: NUT_MANIFEST.label },
      ]
    : []),
  { id: 'view.fitAll', label: 'Fit all', shortcut: 'F' },
  { id: 'view.toggleProjection', label: 'Toggle Ortho / Persp', shortcut: 'P' },
  { id: 'view.front', label: 'View: Front', shortcut: 'Num 1' },
  { id: 'view.back', label: 'View: Back', shortcut: 'Ctrl+Num 1' },
  { id: 'view.right', label: 'View: Right', shortcut: 'Num 3' },
  { id: 'view.left', label: 'View: Left', shortcut: 'Ctrl+Num 3' },
  { id: 'view.top', label: 'View: Top', shortcut: 'Num 7' },
  { id: 'view.bottom', label: 'View: Bottom', shortcut: 'Ctrl+Num 7' },
  { id: 'view.zoomIn', label: 'Zoom in', shortcut: '=' },
  { id: 'view.zoomOut', label: 'Zoom out', shortcut: '-' },
  { id: 'edit.undo', label: 'Undo', shortcut: 'Ctrl+Z' },
  { id: 'edit.redo', label: 'Redo', shortcut: 'Ctrl+Y' },
  { id: 'edit.delete', label: 'Delete', shortcut: 'Delete' },
  { id: 'edit.duplicate', label: 'Duplicate', shortcut: 'Ctrl+D' },
  { id: 'edit.copy', label: 'Copy', shortcut: 'Ctrl+C' },
  { id: 'edit.paste', label: 'Paste', shortcut: 'Ctrl+V' },
  { id: 'edit.selectAll', label: 'Select all', shortcut: 'Ctrl+A' },
  { id: 'view.toggleGrid', label: 'Toggle grid', shortcut: 'Shift+G' },
  { id: 'view.toggleSnap', label: 'Toggle snap', shortcut: 'Shift+S' },
  { id: 'help.shortcuts', label: 'Keyboard shortcuts', shortcut: 'F1' },
  { id: 'select.vertex', label: 'Select vertices', shortcut: '1' },
  { id: 'select.edge', label: 'Select edges', shortcut: '2' },
  { id: 'select.face', label: 'Select faces', shortcut: '3' },
  { id: 'select.toggleBody', label: 'Select bodies / last mode', shortcut: 'Tab' },
  { id: 'project.export', label: 'Export .3da', shortcut: 'Ctrl+S' },
  { id: 'machine.export', label: 'Export for machine…' },
  { id: 'svg.import', label: 'Import SVG…', shortcut: 'Ctrl+I' },
  { id: 'svg.export', label: 'Export sketch as SVG…', shortcut: 'Ctrl+Shift+E' },
  { id: 'sketch.send', label: 'Send sketch…' },
  { id: PROJECT_IMAGES_MANIFEST.actionId, label: PROJECT_IMAGES_MANIFEST.label },
];

const baseActionIds = new Set(CORE_COMMAND_CATALOG.map((cmd) => cmd.id));
const registeredModeExtras: readonly CommandEntry[] = collectModeCommands(MODE_REGISTRY).filter(
  (cmd) => !baseActionIds.has(cmd.id),
);

/** Tools and view commands the desktop command search box can run. */
export const COMMAND_CATALOG: readonly CommandEntry[] = [
  ...CORE_COMMAND_CATALOG,
  ...registeredModeExtras,
];

/** Case-insensitive name filter. An empty query returns every command. */
export function filterCommands(
  commands: readonly CommandEntry[],
  query: string,
): readonly CommandEntry[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') return commands;
  return commands.filter((command) => command.label.toLowerCase().includes(needle));
}
