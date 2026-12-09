import type { ModeCommandContribution, ModeManifest } from '@3da/core';

export const MATERIALS_MODE_COMMANDS: readonly ModeCommandContribution[] = [];

/** Materials mode declarative manifest (`spb2-14`, `Mat.` compact label, `Alt+8`). */
export const MATERIALS_MODE_MANIFEST: ModeManifest = {
  id: 'materials',
  label: 'Materials',
  shortLabel: 'Mat.',
  shortcut: 'Alt+8',
  digit: 'Digit8',
  order: 3,
  enabled: true,
  ownObjectTypes: ['body'],
  ghostableObjectTypes: ['sketch'],
  commands: MATERIALS_MODE_COMMANDS,
  keys: [],
};

/** Lazily loads the Materials mode runtime chunk on demand. */
export async function loadMaterialsModeModule() {
  const mod = await import('./materialsModeRuntime');
  return mod.materialsModeModule;
}
