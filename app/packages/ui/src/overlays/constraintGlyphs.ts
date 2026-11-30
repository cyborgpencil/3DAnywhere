/** Hold time before a glyph opens its Delete / Swap menu (DESIGN.md §8). */
export const CONSTRAINT_HOLD_MS = 450;

const SWAP: Readonly<Record<string, string>> = {
  horizontal: 'vertical',
  vertical: 'horizontal',
  parallel: 'perpendicular',
  perpendicular: 'parallel',
};

const LABEL: Readonly<Record<string, string>> = {
  horizontal: 'Horizontal',
  vertical: 'Vertical',
  parallel: 'Parallel',
  perpendicular: 'Perpendicular',
};

/** Kind a glyph can swap to from its hold menu, or null. */
export function constraintSwapTarget(kind: string): string | null {
  return SWAP[kind] ?? null;
}

/** Button text for the swap action, e.g. "Swap to Vertical". */
export function constraintSwapLabel(kind: string): string | null {
  const to = constraintSwapTarget(kind);
  return to ? `Swap to ${LABEL[to] ?? to}` : null;
}
