import type { ModeManifest } from '@3da/core';

/**
 * Measure mode declarative manifest (eager metadata; chrome, math and the photo-calibration core
 * load lazily). `Alt+9` because `Alt+8` is Materials. Registered only behind the `measureMode` flag.
 */
export const MEASURE_MODE_MANIFEST: ModeManifest = {
  id: 'measure',
  label: 'Measure',
  shortcut: 'Alt+9',
  digit: 'Digit9',
  order: 9,
  enabled: true,
  ownObjectTypes: [],
  ghostableObjectTypes: [],
  commands: [],
  keys: [],
  panelTools: [
    'camera',
    'photo',
    'calibrate',
    'distance',
    'polyline',
    'circle',
    'hole2hole',
    'bolt',
    'angle',
  ],
};

/** Lazily loads the Measure mode runtime chunk on demand. */
export async function loadMeasureModeModule() {
  const mod = await import('./measureModeRuntime');
  return mod.measureModeModule;
}
