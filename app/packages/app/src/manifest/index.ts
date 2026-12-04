import type { Tool } from '@3da/core';
import { DEFAULT_KEYMAP, type KeyBinding } from '@3da/input';
import { createConstrainTool } from '../../../features/3d-view/src/index';
import {
  BOOLEAN_FEATURE_MANIFEST,
  type PartFeatureManifest,
} from '../../../features/boolean/src/manifest';
import { createDimensionTool } from '../../../features/dimensions/src/index';
import { STEP1_SKETCH_TOOL_DESCRIPTORS } from '../../../features/sketch/src/manifest';
import { createLazySketchTools } from '../sketch/lazySketchTools';

/** Eager Part-mode feature manifests (metadata + key bindings; sessions load lazily). */
export const PART_FEATURE_MANIFESTS: readonly PartFeatureManifest[] = [BOOLEAN_FEATURE_MANIFEST];

/** Keymap built from DEFAULT_KEYMAP plus each manifest's key binding (deduplicated). */
export function buildAppKeymap(): readonly KeyBinding[] {
  const out: KeyBinding[] = [...DEFAULT_KEYMAP];
  for (const manifest of PART_FEATURE_MANIFESTS) {
    const b = manifest.key;
    const exists = out.some(
      (item) =>
        item.key === b.key &&
        item.ctrlOrMeta === b.ctrlOrMeta &&
        item.shift === b.shift &&
        item.alt === b.alt &&
        item.action === b.action,
    );
    if (!exists) {
      out.push({
        key: b.key,
        ctrlOrMeta: b.ctrlOrMeta,
        shift: b.shift,
        alt: b.alt,
        action: b.action,
      });
    }
  }
  return out;
}

/** Returns all registered Step 1 and Step 2 feature tools for the app composition root. */
export function createFeatureTools(): readonly Tool[] {
  return [
    ...createLazySketchTools(STEP1_SKETCH_TOOL_DESCRIPTORS),
    createDimensionTool(),
    createConstrainTool(),
  ];
}
