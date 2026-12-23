import type { ModeModule } from '@3da/core';
import { ELECTRONICS_MODE_MANIFEST } from './electronicsMode';

export const electronicsModeModule: ModeModule = {
  id: 'electronics',
  manifest: ELECTRONICS_MODE_MANIFEST,
};
