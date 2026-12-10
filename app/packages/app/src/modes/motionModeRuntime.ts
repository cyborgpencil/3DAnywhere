import type { ModeModule } from '@3da/core';
import { MOTION_MODE_MANIFEST } from './motionMode';

export const motionModeModule: ModeModule = {
  id: 'motion',
  manifest: MOTION_MODE_MANIFEST,
};
