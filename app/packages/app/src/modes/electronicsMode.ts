import type { ModeManifest } from '@3da/core';

/**
 * Electronics mode declarative manifest (eager metadata; schematic canvas, starter library,
 * and UI chrome load lazily). Dropdown-only with no `Alt+digit` shortcut because `Alt+1..Alt+0`
 * are already assigned. Gated behind `electronicsMode` (OFF by default in Phases 1-2).
 */
export const ELECTRONICS_MODE_MANIFEST: ModeManifest = {
  id: 'electronics',
  label: 'Electronics',
  shortLabel: 'Elec',
  shortcut: '',
  digit: '',
  order: 11,
  enabled: false,
  ownObjectTypes: ['electronics'],
  ghostableObjectTypes: ['body', 'sketch'],
  commands: [{ id: 'mode.electronics', label: 'Switch to Electronics mode' }],
  keys: [],
  panelTools: ['select', 'place', 'wire', 'label', 'power', 'noconnect'],
};

/** Lazily loads the Electronics mode runtime chunk on demand. */
export async function loadElectronicsModeModule() {
  const mod = await import('./electronicsModeRuntime');
  return mod.electronicsModeModule;
}
