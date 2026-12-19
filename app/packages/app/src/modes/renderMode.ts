import type { ModeManifest } from '@3da/core';

/**
 * Render Mode declarative manifest (eager metadata; lighting panels, finish presets, and UI chrome
 * load lazily). `Alt+0` is free alongside `Alt+1..Alt+9`. Registered behind `renderMode` (default ON).
 */
export const RENDER_MODE_MANIFEST: ModeManifest = {
  id: 'render',
  label: 'Render',
  shortcut: 'Alt+0',
  digit: 'Digit0',
  order: 10,
  enabled: true,
  ownObjectTypes: [],
  ghostableObjectTypes: ['body', 'cam'],
  commands: [],
  keys: [],
  panelTools: ['return', 'lighting', 'material', 'stage', 'turntable', 'clean-view', 'snapshot'],
};

/** Lazily loads the Render Mode runtime chunk on demand. */
export async function loadRenderModeModule() {
  const mod = await import('./renderModeRuntime');
  return mod.renderModeModule;
}
