import type { Feature, NodeId, RollbackTarget } from '@3da/core';
import type { TimelineFeatureStatus } from '@3da/ui';

export type EditPreviewMode = 'pre-feature' | 'full';

/**
 * Computes the transient base rollback (features `0 .. i - 1`) while editing feature `i`
 * so the user picks faces/edges/targets in the state that existed before feature `i` ran.
 * Returns `null` when not editing or when the user toggled `Full preview`.
 */
export function computeEditRollback(
  features: readonly Feature[],
  editingFeatureId: NodeId | null,
  mode: EditPreviewMode,
): RollbackTarget | null {
  if (editingFeatureId === null || mode === 'full') return null;
  const idx = features.findIndex((f) => f.id === editingFeatureId);
  if (idx < 0) return null;
  if (idx === 0) return { mode: 'start' };
  const prev = features[idx - 1];
  return prev ? { mode: 'after', featureId: prev.id } : { mode: 'start' };
}

/**
 * Computes the transient rollback for live preview evaluation while editing feature `i`
 * (`features[0 .. i]` in `pre-feature` mode, or `undefined` to evaluate full timeline in `full` mode).
 */
export function computePreviewRollback(
  features: readonly Feature[],
  editingFeatureId: NodeId | null,
  mode: EditPreviewMode,
): RollbackTarget | undefined {
  if (editingFeatureId === null || mode === 'full') return undefined;
  const idx = features.findIndex((f) => f.id === editingFeatureId);
  if (idx < 0) return undefined;
  return { mode: 'after', featureId: editingFeatureId };
}

/** Effective timeline rollback displayed in chrome (transient edit context overrides committed). */
export function effectiveTimelineRollback(
  committed: RollbackTarget,
  editRollback: RollbackTarget | null,
): RollbackTarget {
  return editRollback ?? committed;
}

/** True when a timeline feature has a warning or failed status needing user re-pick/fix. */
export function isFeatureBrokenReference(status: TimelineFeatureStatus | undefined): boolean {
  return status?.status === 'warning' || status?.status === 'failed';
}

/** Stable key comparing two optional RollbackTargets for equality. */
export function rollbackTargetKey(target: RollbackTarget | null | undefined): string {
  if (!target) return 'none';
  return target.mode === 'after' ? `after:${target.featureId}` : target.mode;
}
