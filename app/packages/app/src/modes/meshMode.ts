import type { ModeCommandContribution, ModeManifest } from '@3da/core';
import { MESH_MODE_COMMAND_ENTRIES } from '../../../features/mesh-mode/src/manifest';

export const MESH_MODE_COMMANDS: readonly ModeCommandContribution[] = MESH_MODE_COMMAND_ENTRIES;

/** Mesh mode declarative manifest (eager metadata; runtime, UI & manifold worker load lazily). */
export const MESH_MODE_MANIFEST: ModeManifest = {
  id: 'mesh',
  label: 'Mesh',
  shortcut: 'Alt+3',
  digit: 'Digit3',
  order: 3.5,
  enabled: true,
  ownObjectTypes: ['mesh'],
  ghostableObjectTypes: ['body', 'sketch'],
  commands: MESH_MODE_COMMANDS,
  keys: [],
  panelTools: ['add', 'extrude', 'subdivide', 'merge', 'delete', 'boolean'],
};

/** Lazily loads the Mesh mode runtime chunk on demand. */
export async function loadMeshModeModule() {
  const mod = await import('./meshModeRuntime');
  return mod.meshModeModule;
}
