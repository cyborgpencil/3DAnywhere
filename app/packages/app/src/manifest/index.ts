import type { Tool } from '@3da/core';
import { createStep1SketchTools } from '../../../features/sketch/src/index';

/** Returns all registered Step 1 feature tools for the app composition root. */
export function createFeatureTools(): readonly Tool[] {
  return [...createStep1SketchTools()];
}
