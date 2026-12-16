import type { ModeCommandContribution, ModeManifest } from '@3da/core';
import { DRAW_MODE_COMMAND_ENTRIES } from '../../../features/draw-mode/src/manifest';
import { SVG_MODE_COMMAND_ENTRIES } from '../../../features/svg-mode/src/manifest';
import { SKETCH_MODE_COMMANDS } from './sketchMode';

export const DRAW_MODE_COMMANDS: readonly ModeCommandContribution[] = [
  ...SKETCH_MODE_COMMANDS,
  ...SVG_MODE_COMMAND_ENTRIES,
  ...DRAW_MODE_COMMAND_ENTRIES,
];

/** Unified Draw mode declarative manifest (active when `drawMode` feature flag is enabled). */
export const DRAW_MODE_MANIFEST: ModeManifest = {
  id: 'draw',
  label: 'Draw',
  shortcut: 'Alt+1',
  digit: 'Digit1',
  order: 1,
  enabled: false,
  ownObjectTypes: ['sketch', 'svg'],
  ghostableObjectTypes: ['body'],
  commands: DRAW_MODE_COMMANDS,
  keys: [],
  panelTools: [
    'layers',
    'document',
    'offset',
    'hatch',
    'stroke-outline',
    'combine-regions',
    'trace',
    'to-mesh',
  ],
};

/** Lazily loads the Draw mode runtime chunk on demand. */
export async function loadDrawModeModule() {
  const mod = await import('./drawModeRuntime');
  return mod.drawModeModule;
}
