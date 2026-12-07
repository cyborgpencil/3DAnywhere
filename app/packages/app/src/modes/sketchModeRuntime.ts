import type { ModeModule } from '@3da/core';
import { SKETCH_MODE_MANIFEST } from './sketchMode';

export const sketchModeModule: ModeModule = {
  id: 'sketch',
  manifest: SKETCH_MODE_MANIFEST,
};
