import { formatLength, type DisplayUnit, type Vec2Mm } from '@3da/core';

/**
 * Hover chip. `formatLength` already includes the unit, so the chip writes it once
 * (`X 1.000 · Y 0.500 in`), matching the cursor readout.
 */
export function formatHoleHoverReadout(
  pointMm: Vec2Mm,
  unit: DisplayUnit,
  precision: number,
): string {
  const fmt = (mm: number): string => formatLength(mm, unit, { precision, includeUnit: false });
  return `X ${fmt(pointMm.x)} · Y ${fmt(pointMm.y)} ${unit}`;
}
