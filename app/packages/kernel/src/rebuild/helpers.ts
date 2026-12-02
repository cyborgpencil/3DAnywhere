import type { Feature, MoveFeature, RollbackTarget } from '@3da/core';
import type { KernelProfile2D, KernelShapeSummary } from '../protocol/types';

export type FilteredFeatures = {
  readonly active: readonly Feature[];
  readonly skippedAfterRollback: readonly Feature[];
};

/** Splits a timeline feature list into active features and features skipped past rollback. */
export function filterActiveFeatures(
  features: readonly Feature[],
  rollback?: RollbackTarget,
): FilteredFeatures {
  if (!rollback || rollback.mode === 'end') {
    return { active: features, skippedAfterRollback: [] };
  }
  if (rollback.mode === 'start') {
    return { active: [], skippedAfterRollback: features };
  }
  const index = features.findIndex((feature) => feature.id === rollback.featureId);
  if (index === -1) {
    return { active: features, skippedAfterRollback: [] };
  }
  return {
    active: features.slice(0, index + 1),
    skippedAfterRollback: features.slice(index + 1),
  };
}

function fnv1aHex(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Computes a deterministic input hash for caching feature rebuild results. */
export function hashFeatureInput(
  feature: Feature,
  profile: KernelProfile2D | undefined,
  previousHash: string,
): string {
  const payload = JSON.stringify({ feature, profile: profile ?? null, previousHash });
  return fnv1aHex(payload);
}

export type KeepLastGoodState<T> = {
  readonly get: () => T | null;
  readonly commit: (value: T) => void;
  readonly clear: () => void;
};

/** Stores the most recent valid rebuild result for rollback when a later rebuild fails. */
export function createKeepLastGoodState<T>(): KeepLastGoodState<T> {
  let lastGood: T | null = null;
  return {
    get: () => lastGood,
    commit: (value: T) => {
      lastGood = value;
    },
    clear: () => {
      lastGood = null;
    },
  };
}

/** True for a Move that translates kernel solids (sketch, plane and entity moves are document-only). */
export function isSolidMove(feature: Feature): feature is MoveFeature {
  return feature.kind === 'move' && feature.targetKind === 'solid';
}

/** Indexes of the built shapes a solid Move translates (matched by feature id or handle id). */
export function movedShapeIndexes(
  feature: MoveFeature,
  built: readonly Pick<KernelShapeSummary, 'handleId' | 'featureId'>[],
): number[] {
  const indexes: number[] = [];
  built.forEach((shape, index) => {
    const hit =
      feature.targetIds.includes(shape.handleId) ||
      (shape.featureId !== null && feature.targetIds.includes(shape.featureId));
    if (hit) indexes.push(index);
  });
  return indexes;
}
