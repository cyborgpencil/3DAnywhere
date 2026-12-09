import type { ModeCommandContribution, ModeManifest } from '@3da/core';
import { SVG_MODE_COMMAND_ENTRIES } from '../../../features/svg-mode/src/manifest';

export const SVG_MODE_COMMANDS: readonly ModeCommandContribution[] = SVG_MODE_COMMAND_ENTRIES;

/** SVG mode declarative manifest (eager metadata; runtime & trace tools load lazily). */
export const SVG_MODE_MANIFEST: ModeManifest = {
  id: 'svg',
  label: 'SVG',
  shortcut: 'Alt+4',
  digit: 'Digit4',
  order: 4,
  enabled: true,
  ownObjectTypes: ['svg', 'sketch'],
  ghostableObjectTypes: ['body'],
  commands: SVG_MODE_COMMANDS,
  keys: [],
  panelTools: ['layers', 'offset', 'hatch', 'stroke-outline', 'combine-regions', 'trace'],
};

/** Lazily loads the SVG mode runtime chunk on demand. */
export async function loadSvgModeModule() {
  const mod = await import('./svgModeRuntime');
  return mod.svgModeModule;
}
