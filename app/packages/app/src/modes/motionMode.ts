import type { ModeManifest } from '@3da/core';

/** Motion mode declarative manifest (eager metadata; panels, rail and transport load lazily). */
export const MOTION_MODE_MANIFEST: ModeManifest = {
  id: 'motion',
  label: 'Motion',
  shortcut: 'Alt+7',
  digit: 'Digit7',
  order: 7,
  enabled: true,
  ownObjectTypes: ['motion'],
  ghostableObjectTypes: ['body', 'sketch'],
  commands: [],
  keys: [],
  panelTools: ['joint', 'pose', 'keyframe', 'playback', 'joints'],
};

/** Lazily loads the Motion mode runtime chunk on demand. */
export async function loadMotionModeModule() {
  const mod = await import('./motionModeRuntime');
  return mod.motionModeModule;
}
