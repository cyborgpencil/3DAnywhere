import type { PartRailDescriptor } from '@3da/core';
import type { LeftRailPartAction } from '@3da/ui';
import { BOOLEAN_FEATURE_MANIFEST } from '../../../features/boolean/src/manifest';
import { BRIDGE_FEATURE_MANIFEST } from '../../../features/bridge-tool/src/manifest';
import { EXTRUDE_FEATURE_MANIFEST } from '../../../features/extrude/src/manifest';
import {
  CHAMFER_FEATURE_MANIFEST,
  FILLET_FEATURE_MANIFEST,
} from '../../../features/fillet/src/manifest';
import { HOLE_FEATURE_MANIFEST } from '../../../features/hole/src/manifest';
import { PATTERN_FEATURE_MANIFEST } from '../../../features/pattern/src/manifest';
import { REVOLVE_FEATURE_MANIFEST } from '../../../features/revolve/src/manifest';
import { SHELL_FEATURE_MANIFEST } from '../../../features/solid-tools-plus/src/manifest';
import { SPLIT_FEATURE_MANIFEST } from '../../../features/split/src/manifest';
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
  BRIDGE_FEATURE_MANIFEST,
  SPLIT_FEATURE_MANIFEST,
  SHELL_FEATURE_MANIFEST,
  PATTERN_FEATURE_MANIFEST,
];

/** Planned Part rail entries rendered disabled until a feature manifest replaces them. */
export const PART_PLANNED_RAIL_ENTRIES: readonly PartRailDescriptor[] = [];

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
