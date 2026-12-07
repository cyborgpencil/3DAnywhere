import type { Tool } from '@3da/core';
import { DEFAULT_KEYMAP, type KeyBinding } from '@3da/input';
import { createConstrainTool } from '../../../features/3d-view/src/index';
import { createDimensionTool } from '../../../features/dimensions/src/index';
import { ELLIPSE_TOOL_DESCRIPTOR } from '../../../features/sketch/src/ellipse/manifest';
import { MIRROR_TOOL_DESCRIPTOR } from '../../../features/sketch/src/mirror/manifest';
import { POLYGON_TOOL_DESCRIPTOR } from '../../../features/sketch/src/polygon/manifest';
import { SPLINE_TOOL_DESCRIPTOR } from '../../../features/sketch/src/spline/manifest';
import { TRIM_TOOL_DESCRIPTOR } from '../../../features/sketch/src/trim/manifest';
import { STEP1_SKETCH_TOOL_DESCRIPTORS } from '../../../features/sketch/src/manifest';
import {
  createLazySketchTools,
  ellipseToolLoader,
  mirrorToolLoader,
  polygonToolLoader,
  splineToolLoader,
  trimToolLoader,
} from '../sketch/lazySketchTools';
import { collectModeKeyBindings } from '../modes/registry';
export {
  PART_FEATURE_MANIFESTS,
  PART_PLANNED_RAIL_ENTRIES,
  buildPartRailActions,
  type PartRailActionBinding,
} from './partManifests';

/** Keymap built from DEFAULT_KEYMAP plus each enabled mode's key bindings (deduplicated). */
export function buildAppKeymap(): readonly KeyBinding[] {
  const out: KeyBinding[] = [...DEFAULT_KEYMAP];
  for (const b of collectModeKeyBindings()) {
    const exists = out.some(
      (item) =>
        item.key === b.key &&
        item.code === b.code &&
        item.ctrlOrMeta === b.ctrlOrMeta &&
        item.shift === b.shift &&
        item.alt === b.alt &&
        item.action === b.action,
    );
    if (!exists) {
      out.push(b);
    }
  }
  return out;
}

/** Returns all registered Step 1 and Step 2 feature tools for the app composition root. */
export function createFeatureTools(): readonly Tool[] {
  return [
    ...createLazySketchTools(STEP1_SKETCH_TOOL_DESCRIPTORS),
    ...createLazySketchTools([POLYGON_TOOL_DESCRIPTOR], polygonToolLoader),
    ...createLazySketchTools([ELLIPSE_TOOL_DESCRIPTOR], ellipseToolLoader),
    ...createLazySketchTools([SPLINE_TOOL_DESCRIPTOR], splineToolLoader),
    ...createLazySketchTools([TRIM_TOOL_DESCRIPTOR], trimToolLoader),
    ...createLazySketchTools([MIRROR_TOOL_DESCRIPTOR], mirrorToolLoader),
    createDimensionTool(),
    createConstrainTool(),
  ];
}
