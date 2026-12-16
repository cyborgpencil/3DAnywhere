import type { ModeModule } from '@3da/core';
import { DRAW_MODE_MANIFEST } from './drawMode';

export const drawModeModule: ModeModule = {
  id: 'draw',
  manifest: DRAW_MODE_MANIFEST,
};
