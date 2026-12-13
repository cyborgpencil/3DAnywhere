import type { Feature, FeatureStatus, ParametricObjectInstance, RollbackTarget } from '@3da/core';
import type { FeaturePopupRect, FeaturePopupSide } from '../model/featurePopupTypes';

export type BottomTimelineStatus = {
  readonly status: FeatureStatus;
  readonly message?: string | undefined;
};

export type BottomTimelineFeatureEntry = {
  readonly kind: 'feature';
  readonly id: string;
  readonly feature: Feature;
  readonly label: string;
  readonly shortLabel: string;
  readonly tooltip: string;
  readonly rolled: boolean;
  readonly selected: boolean;
  readonly editing: boolean;
  readonly suppressed: boolean;
  readonly failed: boolean;
  readonly warning: boolean;
};

export type BottomTimelineGroupEntry = {
  readonly kind: 'group';
  readonly id: string;
  readonly instanceId: string;
  readonly definitionId: string;
  readonly name: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly opCount: number;
  readonly firstFeatureId: string;
  readonly lastFeatureId: string;
  readonly featureIds: readonly string[];
  readonly rolled: boolean;
  readonly partialRolled: boolean;
  readonly selected: boolean;
  readonly editing: boolean;
  readonly hasError: boolean;
  readonly expanded: boolean;
};

export type BottomTimelineEntry = BottomTimelineFeatureEntry | BottomTimelineGroupEntry;

export type BottomContextAction = {
  readonly id: string;
  readonly label: string;
  readonly shortLabel?: string | undefined;
  readonly tooltip?: string | undefined;
  readonly testId?: string | undefined;
  readonly primary?: boolean | undefined;
  readonly active?: boolean | undefined;
  readonly onAction: () => void;
};

export type BottomTimelineData = {
  readonly features: readonly Feature[];
  readonly parametricObjects: readonly ParametricObjectInstance[];
  readonly rollback: RollbackTarget;
  readonly selectedFeatureId: string | null;
  readonly editingFeatureId?: string | null | undefined;
  readonly featureStatuses?: Readonly<Record<string, BottomTimelineStatus>> | undefined;
  readonly bodyCount: number;
  readonly contextActions: readonly BottomContextAction[];
  readonly onSelectFeature: (featureId: string) => void;
  readonly onEditFeature: (featureId: string) => void;
  readonly onEditParametricObject?: ((instanceId: string) => void) | undefined;
  readonly onSetRollback: (rollback: RollbackTarget) => void;
  readonly onOpenFeatureMenu?:
    | ((
        featureId: string,
        anchorRect: FeaturePopupRect,
        preferredSide: FeaturePopupSide,
        coarse: boolean,
      ) => void)
    | undefined;
  readonly onOpenParametricMenu?:
    | ((
        instanceId: string,
        anchorRect: FeaturePopupRect,
        preferredSide: FeaturePopupSide,
        coarse: boolean,
      ) => void)
    | undefined;
  readonly onDeleteFeature?: ((featureId: string) => void) | undefined;
};

const KIND_PREFIXES: Readonly<Record<Feature['kind'], string>> = {
  extrude: 'Ex',
  cut: 'Cut',
  fillet: 'Fi',
  hole: 'Ho',
  revolve: 'Rv',
  boolean: 'Bo',
  bridge: 'Br',
  split: 'Sp',
  shell: 'Sh',
  draft: 'Dr',
  sweep: 'Sw',
  loft: 'Lo',
  'linear-pattern': 'Pa',
  'circular-pattern': 'Cp',
  'mirror-body': 'Mi',
  move: 'Mv',
  'direct-edit': 'De',
};

const STANDARD_NAME_RE =
  /^(?:extrude|cut|fillet|chamfer|hole|revolve|boolean|bridge|split|shell|draft|sweep|loft|pattern|linear pattern|circular pattern|mirror|move|direct edit)\s+(\d+)$/i;

/** Formats compact desktop and inner-screen labels for a single feature chip. */
export function formatFeatureChipLabels(feature: Feature): {
  readonly label: string;
  readonly shortLabel: string;
} {
  const prefix =
    feature.kind === 'fillet' && feature.mode === 'chamfer' ? 'Ch' : KIND_PREFIXES[feature.kind];
  const trimmed = feature.name.trim();
  const std = STANDARD_NAME_RE.exec(trimmed);
  if (std?.[1]) {
    const code = `${prefix}${std[1]}`;
    return { label: code, shortLabel: code };
  }
  const label = trimmed.length <= 16 ? trimmed : `${trimmed.slice(0, 15)}…`;
  const trailing = /(\d+)$/.exec(trimmed);
  const shortLabel = trailing?.[1]
    ? `${prefix}${trailing[1]}`
    : trimmed.length <= 8
      ? trimmed
      : `${trimmed.slice(0, 7)}…`;
  return { label, shortLabel };
}

/** Formats a short inner-screen label for a collapsed parametric object chip. */
export function formatGroupShortLabel(name: string): string {
  const trimmed = name.trim();
  if (/rugged\s*(storage\s*)?box/i.test(trimmed)) return 'Box';
  if (/case\s+with\s+inserts/i.test(trimmed)) return 'Case';
  if (/organizer\s*bin/i.test(trimmed)) return 'Bin';
  if (/nuts\s*(and|&)\s*bolts/i.test(trimmed)) return 'Bolt';
  if (/l-?bracket/i.test(trimmed)) return 'L-Brk';
  if (/hose/i.test(trimmed)) return 'Hose';
  if (/clamp/i.test(trimmed)) return 'Clamp';
  if (/track/i.test(trimmed)) return 'Track';
  if (/clip/i.test(trimmed)) return 'Clip';
  if (/parametric\s+enclosure/i.test(trimmed)) return 'Encl';
  const firstWord = trimmed.split(/\s+/)[0] ?? trimmed;
  return firstWord.length <= 8 ? firstWord : `${firstWord.slice(0, 7)}…`;
}

type BuildEntriesArgs = {
  readonly features: readonly Feature[];
  readonly parametricObjects: readonly ParametricObjectInstance[];
  readonly rollback: RollbackTarget;
  readonly selectedFeatureId: string | null;
  readonly editingFeatureId?: string | null | undefined;
  readonly featureStatuses?: Readonly<Record<string, BottomTimelineStatus>> | undefined;
  readonly expandedGroupIds: ReadonlySet<string>;
};

function resolveRollbackEndIndex(features: readonly Feature[], rollback: RollbackTarget): number {
  if (rollback.mode === 'start') return -1;
  if (rollback.mode === 'end') return features.length - 1;
  const idx = features.findIndex((f) => f.id === rollback.featureId);
  return idx >= 0 ? idx : features.length - 1;
}

function buildFeatureEntry(
  feature: Feature,
  index: number,
  rollbackEndIndex: number,
  args: BuildEntriesArgs,
): BottomTimelineFeatureEntry {
  const { label, shortLabel } = formatFeatureChipLabels(feature);
  const st = args.featureStatuses?.[feature.id];
  const failed = st?.status === 'failed';
  const warning = st?.status === 'warning';
  const tooltip = st?.message ? `${feature.name}: ${st.message}` : feature.name;
  return {
    kind: 'feature',
    id: feature.id,
    feature,
    label,
    shortLabel,
    tooltip,
    rolled: index > rollbackEndIndex,
    selected: args.selectedFeatureId === feature.id,
    editing: args.editingFeatureId === feature.id,
    suppressed: feature.suppressed,
    failed,
    warning,
  };
}

function buildGroupEntry(
  instance: ParametricObjectInstance,
  run: readonly { readonly feature: Feature; readonly index: number }[],
  rollbackEndIndex: number,
  args: BuildEntriesArgs,
  expanded: boolean,
): BottomTimelineGroupEntry {
  const first = run[0];
  const last = run[run.length - 1];
  const featureIds = run.map((item) => item.feature.id);
  const startIdx = first?.index ?? 0;
  const endIdx = last?.index ?? 0;
  const rolled = startIdx > rollbackEndIndex;
  const partialRolled = rollbackEndIndex >= startIdx && rollbackEndIndex < endIdx;
  const selected = featureIds.some((id) => id === args.selectedFeatureId);
  const editing = featureIds.some((id) => id === args.editingFeatureId);
  const hasError = featureIds.some((id) => {
    const status = args.featureStatuses?.[id]?.status;
    return status === 'failed' || status === 'warning';
  });
  const short = formatGroupShortLabel(instance.name);
  return {
    kind: 'group',
    id: `group:${instance.id}:${first?.feature.id ?? ''}`,
    instanceId: instance.id,
    definitionId: instance.definitionId,
    name: instance.name,
    label: `${instance.name} (${String(run.length)} ops)`,
    shortLabel: `${short}(${String(run.length)})`,
    opCount: run.length,
    firstFeatureId: first?.feature.id ?? '',
    lastFeatureId: last?.feature.id ?? '',
    featureIds,
    rolled,
    partialRolled,
    selected,
    editing,
    hasError,
    expanded,
  };
}

function resolveBarIndex(
  entries: readonly BottomTimelineEntry[],
  rollback: RollbackTarget,
): number {
  if (entries.length === 0 || rollback.mode === 'start') return 0;
  if (rollback.mode === 'end') return entries.length;
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const entry = entries[i];
    if (!entry) continue;
    if (entry.kind === 'feature' && entry.id === rollback.featureId) {
      return i + 1;
    }
    if (
      entry.kind === 'group' &&
      !entry.expanded &&
      entry.featureIds.includes(rollback.featureId)
    ) {
      return i + 1;
    }
  }
  return entries.length;
}

/** Groups contiguous parametric generator features and computes the rollback bar index. */
export function buildBottomTimelineEntries(args: BuildEntriesArgs): {
  readonly entries: readonly BottomTimelineEntry[];
  readonly barIndex: number;
} {
  const ownerByFeatureId = new Map<string, ParametricObjectInstance>();
  for (const inst of args.parametricObjects) {
    for (const fid of inst.ownedFeatureIds) {
      ownerByFeatureId.set(fid, inst);
    }
  }
  const rollbackEndIndex = resolveRollbackEndIndex(args.features, args.rollback);
  const entries: BottomTimelineEntry[] = [];
  let i = 0;
  while (i < args.features.length) {
    const feat = args.features[i];
    if (!feat) break;
    const owner = ownerByFeatureId.get(feat.id);
    if (!owner) {
      entries.push(buildFeatureEntry(feat, i, rollbackEndIndex, args));
      i += 1;
      continue;
    }
    const run: { readonly feature: Feature; readonly index: number }[] = [];
    while (i < args.features.length) {
      const next = args.features[i];
      if (!next || ownerByFeatureId.get(next.id)?.id !== owner.id) break;
      run.push({ feature: next, index: i });
      i += 1;
    }
    const expanded = args.expandedGroupIds.has(owner.id);
    entries.push(buildGroupEntry(owner, run, rollbackEndIndex, args, expanded));
    if (expanded) {
      for (const item of run) {
        entries.push(buildFeatureEntry(item.feature, item.index, rollbackEndIndex, args));
      }
    }
  }
  return { entries, barIndex: resolveBarIndex(entries, args.rollback) };
}

function lastFeatureIdOf(entry: BottomTimelineEntry): string {
  return entry.kind === 'feature' ? entry.id : entry.lastFeatureId;
}

/** Computes the next RollbackTarget for a step control (`start` / `back` / `forward`). */
export function computeStepRollback(
  entries: readonly BottomTimelineEntry[],
  barIndex: number,
  action: 'start' | 'back' | 'forward',
): RollbackTarget | null {
  if (entries.length === 0) return null;
  if (action === 'start') {
    return barIndex > 0 ? { mode: 'start' } : null;
  }
  if (action === 'back') {
    if (barIndex <= 0) return null;
    let prevSlot = barIndex - 1;
    const prevEntry = prevSlot > 0 ? entries[prevSlot - 1] : undefined;
    if (prevEntry?.kind === 'group' && prevEntry.expanded) {
      prevSlot -= 1;
    }
    if (prevSlot <= 0) return { mode: 'start' };
    const anchor = entries[prevSlot - 1];
    return anchor ? { mode: 'after', featureId: lastFeatureIdOf(anchor) } : { mode: 'start' };
  }
  if (barIndex >= entries.length) return null;
  let nextSlot = barIndex + 1;
  while (nextSlot <= entries.length) {
    const candidate = entries[nextSlot - 1];
    if (candidate?.kind === 'group' && candidate.expanded) {
      nextSlot += 1;
      continue;
    }
    break;
  }
  if (nextSlot >= entries.length) return { mode: 'end' };
  const anchor = entries[nextSlot - 1];
  return anchor ? { mode: 'after', featureId: lastFeatureIdOf(anchor) } : { mode: 'end' };
}

/** Maps a pointer-dragged slot index (`0..entries.length`) to a RollbackTarget. */
export function computeRollbackForSlot(
  entries: readonly BottomTimelineEntry[],
  slotIndex: number,
): RollbackTarget {
  if (entries.length === 0) return { mode: 'end' };
  const clamped = Math.max(0, Math.min(entries.length, Math.round(slotIndex)));
  if (clamped === 0) return { mode: 'start' };
  if (clamped >= entries.length) return { mode: 'end' };
  const entry = entries[clamped - 1];
  if (entry?.kind === 'group' && entry.expanded) {
    const before = clamped >= 2 ? entries[clamped - 2] : undefined;
    return before ? { mode: 'after', featureId: lastFeatureIdOf(before) } : { mode: 'start' };
  }
  return entry ? { mode: 'after', featureId: lastFeatureIdOf(entry) } : { mode: 'end' };
}
