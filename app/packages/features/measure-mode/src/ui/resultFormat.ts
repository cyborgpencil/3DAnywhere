import type { MeasureBuild, MeasureMetric } from '../measureEngine';
import type { MeasureEntry, MeasureSnap, MeasureUnit } from '../measureTypes';
import { formatAngle, formatLength } from '../units';

/** One result row: the saved entry and its computed build (`null` when the picks make no shape). */
export type ResultRow = {
  readonly entry: MeasureEntry;
  readonly build: MeasureBuild | null;
};

/** Formats one metric in the chosen unit. */
export function formatMetric(metric: MeasureMetric, unit: MeasureUnit, snap: MeasureSnap): string {
  if (metric.kind === 'angle') return formatAngle(metric.value);
  if (metric.kind === 'count') return String(Math.round(metric.value));
  return formatLength(metric.value, unit, snap);
}

/** Plain-text rows (one line per measurement) used for Copy. */
export function resultLines(
  rows: readonly ResultRow[],
  unit: MeasureUnit,
  snap: MeasureSnap,
): readonly string[] {
  return rows.map((row) =>
    row.build
      ? `${row.build.title}: ${row.build.metrics.map((m) => `${m.label} ${formatMetric(m, unit, snap)}`).join(', ')}`
      : 'Measurement could not be computed',
  );
}
