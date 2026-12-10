import type { ModeModule } from '@3da/core';
import { SCAN_MODE_MANIFEST } from './scanMode';

export const scanModeModule: ModeModule = {
  id: 'scan',
  manifest: SCAN_MODE_MANIFEST,
};
