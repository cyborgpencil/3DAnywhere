import type { Tool } from '@3da/core';
import { createConstrainTool } from '../../../features/3d-view/src/index';
import { createDimensionTool } from '../../../features/dimensions/src/index';
import { createStep1SketchTools } from '../../../features/sketch/src/index';

/** Returns all registered Step 1 and Step 2 feature tools for the app composition root. */
export function createFeatureTools(): readonly Tool[] {
  return [...createStep1SketchTools(), createDimensionTool(), createConstrainTool()];
}
