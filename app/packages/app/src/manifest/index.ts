import type { PartRailDescriptor, Tool } from '@3da/core';
import { DEFAULT_KEYMAP, type KeyBinding } from '@3da/input';
import type { LeftRailPartAction } from '@3da/ui';
import { createConstrainTool } from '../../../features/3d-view/src/index';
import { BOOLEAN_FEATURE_MANIFEST } from '../../../features/boolean/src/manifest';
import { createDimensionTool } from '../../../features/dimensions/src/index';
import { EXTRUDE_FEATURE_MANIFEST } from '../../../features/extrude/src/manifest';
import {
  CHAMFER_FEATURE_MANIFEST,
  FILLET_FEATURE_MANIFEST,
} from '../../../features/fillet/src/manifest';
import { HOLE_FEATURE_MANIFEST } from '../../../features/hole/src/manifest';
import { REVOLVE_FEATURE_MANIFEST } from '../../../features/revolve/src/manifest';
import { ELLIPSE_TOOL_DESCRIPTOR } from '../../../features/sketch/src/ellipse/manifest';
import { MIRROR_TOOL_DESCRIPTOR } from '../../../features/sketch/src/mirror/manifest';
import { POLYGON_TOOL_DESCRIPTOR } from '../../../features/sketch/src/polygon/manifest';
import { SPLINE_TOOL_DESCRIPTOR } from '../../../features/sketch/src/spline/manifest';
import { TRIM_TOOL_DESCRIPTOR } from '../../../features/sketch/src/trim/manifest';
import { STEP1_SKETCH_TOOL_DESCRIPTORS } from '../../../features/sketch/src/manifest';
import { SPLIT_FEATURE_MANIFEST } from '../../../features/split/src/manifest';
import {
  createLazySketchTools,
  ellipseToolLoader,
  mirrorToolLoader,
  polygonToolLoader,
  splineToolLoader,
  trimToolLoader,
} from '../sketch/lazySketchTools';
import { toUiIcon } from './toUiIcon';

export type PartRailActionBinding = {
  readonly enabled: boolean;
  readonly active: boolean;
  readonly onTap?: (() => void) | undefined;
  readonly disabledReason?: string | undefined;
};

/** Eager Part-mode feature manifests (metadata + key bindings; sessions load lazily). */
export const PART_FEATURE_MANIFESTS: readonly PartRailDescriptor[] = [
  EXTRUDE_FEATURE_MANIFEST,
  REVOLVE_FEATURE_MANIFEST,
  FILLET_FEATURE_MANIFEST,
  CHAMFER_FEATURE_MANIFEST,
  HOLE_FEATURE_MANIFEST,
  BOOLEAN_FEATURE_MANIFEST,
  SPLIT_FEATURE_MANIFEST,
];

/** Planned Part rail entries rendered disabled until a feature manifest replaces them. */
export const PART_PLANNED_RAIL_ENTRIES: readonly PartRailDescriptor[] = [
  {
    id: 'part.shell',
    actionId: 'tool.leave',
    railId: 'shell',
    label: 'Shell',
    modes: ['model'],
    rail: { group: 'left-part', icon: 'shell', order: 80 },
    disabledReason: 'Shell: coming later',
  },
  {
    id: 'part.pattern',
    actionId: 'tool.leave',
    railId: 'pattern',
    label: 'Pattern',
    modes: ['model'],
    rail: { group: 'left-part', icon: 'pattern', order: 90 },
    disabledReason: 'Pattern: coming later',
  },
];

/** Builds ordered LeftRail Part actions from eager manifests and runtime enable/tap state. */
export function buildPartRailActions(
  bindings: Readonly<Partial<Record<string, PartRailActionBinding>>>,
  manifests: readonly PartRailDescriptor[] = PART_FEATURE_MANIFESTS,
  planned: readonly PartRailDescriptor[] = PART_PLANNED_RAIL_ENTRIES,
): readonly LeftRailPartAction[] {
  const registeredIds = new Set(manifests.map((m) => m.railId));
  const combined = [...manifests, ...planned.filter((p) => !registeredIds.has(p.railId))].sort(
    (a, b) => a.rail.order - b.rail.order,
  );
  return combined.map((d) => {
    const binding = bindings[d.railId];
    return {
      id: d.railId,
      label: d.label,
      tooltipLabel: d.tooltipLabel,
      icon: toUiIcon(d.rail.icon),
      shortcut: d.shortcut ?? d.key?.label,
      disabledReason: binding?.disabledReason ?? d.disabledReason,
      enabled: Boolean(binding?.enabled && binding.onTap),
      active: Boolean(binding?.active),
      onTap: binding?.onTap,
    };
  });
}

/** Keymap built from DEFAULT_KEYMAP plus each manifest's key binding (deduplicated). */
export function buildAppKeymap(): readonly KeyBinding[] {
  const out: KeyBinding[] = [...DEFAULT_KEYMAP];
  for (const manifest of PART_FEATURE_MANIFESTS) {
    const b = manifest.key;
    if (!b) continue;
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
    ...createLazySketchTools([POLYGON_TOOL_DESCRIPTOR], polygonToolLoader),
    ...createLazySketchTools([ELLIPSE_TOOL_DESCRIPTOR], ellipseToolLoader),
    ...createLazySketchTools([SPLINE_TOOL_DESCRIPTOR], splineToolLoader),
    ...createLazySketchTools([TRIM_TOOL_DESCRIPTOR], trimToolLoader),
    ...createLazySketchTools([MIRROR_TOOL_DESCRIPTOR], mirrorToolLoader),
    createDimensionTool(),
    createConstrainTool(),
  ];
}
