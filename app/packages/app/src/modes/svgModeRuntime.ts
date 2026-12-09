import type { ModeModule } from '@3da/core';
import { SVG_MODE_MANIFEST } from './svgMode';

export const svgModeModule: ModeModule = {
  id: 'svg',
  manifest: SVG_MODE_MANIFEST,
};
