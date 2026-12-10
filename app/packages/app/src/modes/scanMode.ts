import type { ModeCommandContribution, ModeManifest } from '@3da/core';
import { SCAN_MODE_COMMAND_ENTRIES } from '../../../features/scan-mode/src/manifest';

export const SCAN_MODE_COMMANDS: readonly ModeCommandContribution[] = SCAN_MODE_COMMAND_ENTRIES;

/** Scan mode declarative manifest (eager metadata; runtime & compute worker load lazily). */
export const SCAN_MODE_MANIFEST: ModeManifest = {
  id: 'scan',
  label: 'Scan',
  shortcut: 'Alt+5',
  digit: 'Digit5',
  order: 5,
  enabled: true,
  ownObjectTypes: ['scan'],
  ghostableObjectTypes: ['body', 'sketch'],
  commands: SCAN_MODE_COMMANDS,
  keys: [],
  panelTools: ['import', 'crop', 'clean', 'decimate', 'remesh', 'reconstruct', 'slice', 'toMesh'],
};

/** Lazily loads the Scan mode runtime chunk on demand. */
export async function loadScanModeModule() {
  const mod = await import('./scanModeRuntime');
  return mod.scanModeModule;
}
