import type { ModeCommandContribution, ModeManifest } from '@3da/core';

export const CAM_MODE_COMMANDS: readonly ModeCommandContribution[] = [
  { id: 'tool.camSetup', label: 'CAM Stock & WCS Setup', shortcut: 'W' },
  { id: 'tool.camToolLibrary', label: 'CAM Tool Library', shortcut: 'T' },
  { id: 'tool.camRoughing', label: 'CAM 3D Roughing & Contour', shortcut: 'R' },
  { id: 'tool.camFinishing', label: 'CAM 3D Finishing', shortcut: 'F' },
  { id: 'tool.camDrilling', label: 'CAM 3D Drilling', shortcut: 'D' },
  { id: 'tool.camSimulate', label: 'CAM Stock Simulation', shortcut: 'M' },
  { id: 'tool.camPostExport', label: 'Export CAM G-code (.nc)', shortcut: 'P' },
];

/** CAM mode declarative manifest (eager metadata; runtime & UI panels load lazily). */
export const CAM_MODE_MANIFEST: ModeManifest = {
  id: 'cam',
  label: 'CAM',
  shortcut: 'Alt+6',
  digit: 'Digit6',
  order: 6,
  enabled: true,
  ownObjectTypes: ['cam'],
  ghostableObjectTypes: ['body'],
  commands: CAM_MODE_COMMANDS,
  keys: [],
};

/** Lazily loads the CAM mode module chunk on demand. */
export async function loadCamModeModule() {
  const mod = await import('./camModeRuntime');
  return mod.camModeModule;
}
