import type { MeasureBuild, MeasureMetric } from '../measureEngine';
import type { MeasureEntry, MeasureSnap, MeasureUnit } from '../measureTypes';
import { MM_PER_INCH, formatAngle, formatLength } from '../units';

/** One result row: the saved entry and its computed build (`null` when the picks make no shape). */
export type ResultRow = {
  readonly entry: MeasureEntry;
  readonly build: MeasureBuild | null;
};

/** Formats an area metric in `mm²` or `in²`. */
export function formatArea(areaMm2: number, unit: MeasureUnit): string {
  if (!Number.isFinite(areaMm2)) return '—';
  if (unit === 'in' || unit === 'frac') {
    const sqIn = areaMm2 / (MM_PER_INCH * MM_PER_INCH);
    return `${sqIn.toFixed(3)} in²`;
  }
  return `${areaMm2.toFixed(2)} mm²`;
}

/** Formats one metric in the chosen unit. */
export function formatMetric(metric: MeasureMetric, unit: MeasureUnit, snap: MeasureSnap): string {
  if (metric.kind === 'angle') return formatAngle(metric.value);
  if (metric.kind === 'count') return String(Math.round(metric.value));
  if (metric.kind === 'area') return formatArea(metric.value, unit);
  return formatLength(metric.value, unit, snap);
}

/** Primary display label drawn on the photo overlay for a row. */
export function overlayLabelForRow(row: ResultRow, unit: MeasureUnit, snap: MeasureSnap): string {
  if (!row.build) return '';
  if (row.entry.tool === 'note') {
    return row.entry.text?.trim() || 'Note';
  }
  const head = row.build.metrics[0];
  return head ? formatMetric(head, unit, snap) : '';
}

/** Plain-text rows (one line per measurement) used for Copy. */
export function resultLines(
  rows: readonly ResultRow[],
  unit: MeasureUnit,
  snap: MeasureSnap,
): readonly string[] {
  return rows.map((row) => {
    if (!row.build) return 'Measurement could not be computed';
    if (row.entry.tool === 'note') {
      return `Note: ${row.entry.text?.trim() || 'Note'}`;
    }
    return `${row.build.title}: ${row.build.metrics.map((m) => `${m.label} ${formatMetric(m, unit, snap)}`).join(', ')}`;
  });
}
