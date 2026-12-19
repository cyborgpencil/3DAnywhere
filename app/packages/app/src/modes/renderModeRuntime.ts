import type { ModeModule } from '@3da/core';
import { RENDER_MODE_MANIFEST } from './renderMode';

export const renderModeModule: ModeModule = {
  id: 'render',
  manifest: RENDER_MODE_MANIFEST,
};
