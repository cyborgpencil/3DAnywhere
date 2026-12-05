import type { EdgeRef } from './types';

/** Returns a canonical EdgeRef with `roleA <= roleB`. */
export function canonicalizeEdgeRef(ref: EdgeRef): EdgeRef {
  return ref.roleA <= ref.roleB
    ? ref
    : { featureId: ref.featureId, roleA: ref.roleB, roleB: ref.roleA };
}

/** Deterministic string key for an EdgeRef. */
export function edgeRefKey(ref: EdgeRef): string {
  const c = canonicalizeEdgeRef(ref);
  return `${c.featureId}|${c.roleA}|${c.roleB}`;
}
