import type { EdgeRef } from '@3da/core';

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

/** Adds, toggles, or replaces an EdgeRef in a draft selection list. */
export function toggleEdgeRef(
  current: readonly EdgeRef[],
  incoming: EdgeRef,
  mode: 'toggle' | 'add' | 'replace',
): EdgeRef[] {
  const ref = canonicalizeEdgeRef(incoming);
  const key = edgeRefKey(ref);
  if (mode === 'replace') {
    return [ref];
  }
  const index = current.findIndex((item) => edgeRefKey(item) === key);
  if (mode === 'toggle') {
    if (index >= 0) {
      return current.filter((_, i) => i !== index);
    }
    return [...current, ref];
  }
  if (index >= 0) {
    return [...current];
  }
  return [...current, ref];
}

/** Counts unique tagged edges added by tangent chains beyond the explicitly picked edges. */
export function countTangentChainAdded(
  picked: readonly EdgeRef[],
  chainMap: ReadonlyMap<string, readonly EdgeRef[]>,
  tangentChain: boolean,
): number {
  if (!tangentChain || picked.length === 0) return 0;
  const pickedKeys = new Set(picked.map(edgeRefKey));
  const extraKeys = new Set<string>();
  for (const ref of picked) {
    const neighbors = chainMap.get(edgeRefKey(ref)) ?? [];
    for (const neighbor of neighbors) {
      const k = edgeRefKey(neighbor);
      if (!pickedKeys.has(k)) {
        extraKeys.add(k);
      }
    }
  }
  return extraKeys.size;
}

/** Human-readable label for a role-tagged edge reference. */
export function formatEdgeRefLabel(ref: EdgeRef): string {
  return `${ref.roleA} / ${ref.roleB}`;
}
