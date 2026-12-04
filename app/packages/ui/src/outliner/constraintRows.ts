/** Row geometry shared with `.outliner-row`: base padding, indent per depth, handle + eye + lock columns. */
const ROW_BASE_PX = 4;
const DEPTH_STEP_PX = 14;
const LEADING_COLUMNS_PX = 76;

/**
 * Left padding for a sketch's constraint rows: one level deeper than the sketch row,
 * so the label lines up with a child row's name instead of floating at a fixed inset.
 */
export function constraintIndentPx(sketchDepth: number): number {
  return ROW_BASE_PX + (Math.max(0, sketchDepth) + 1) * DEPTH_STEP_PX + LEADING_COLUMNS_PX;
}

/** `horizontal` → `Horizontal`, `point on line` → `Point on line` (sentence case, like other rows). */
export function formatConstraintLabel(label: string): string {
  const text = label.trim();
  return text.length === 0 ? 'Constraint' : text.charAt(0).toUpperCase() + text.slice(1);
}
