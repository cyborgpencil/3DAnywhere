import type { Tool } from '@3da/core';
import { createConstrainTool } from '../../../features/3d-view/src/index';
import { createDimensionTool } from '../../../features/dimensions/src/index';
import { STEP1_SKETCH_TOOL_DESCRIPTORS } from '../../../features/sketch/src/manifest';
import { createLazySketchTools } from '../sketch/lazySketchTools';

/** Returns all registered Step 1 and Step 2 feature tools for the app composition root. */
export function createFeatureTools(): readonly Tool[] {
  return [
    ...createLazySketchTools(STEP1_SKETCH_TOOL_DESCRIPTORS),
    createDimensionTool(),
    createConstrainTool(),
  ];
}
