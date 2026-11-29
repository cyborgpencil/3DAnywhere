import type { SelectionFilterState } from '@3da/ui';

export function toggleFilter(
  current: SelectionFilterState,
  key: keyof SelectionFilterState,
): SelectionFilterState {
  const next = { ...current, [key]: !current[key] };
  if (!next.body && !next.face && !next.edge) {
    return { ...next, body: true };
  }
  return next;
}
