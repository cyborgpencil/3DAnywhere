export type ScaleCheckSnapshot = {
  readonly photoLabel: string;
  readonly featureLabel: string;
  readonly valueMm: number;
};

export type ScaleCheckStatus = 'match' | 'warn' | 'mismatch';

export type ScaleCheckComparison = {
  readonly first: ScaleCheckSnapshot;
  readonly second: ScaleCheckSnapshot;
  readonly meanMm: number;
  readonly diffMm: number;
  readonly mismatchPct: number;
  readonly scaleRatio: number;
  readonly status: ScaleCheckStatus;
  readonly message: string;
};

export type ScaleCheckOptions = {
  readonly warnPct?: number | undefined;
  readonly failPct?: number | undefined;
};

/**
 * Compares the same physical feature measured across two calibrated photos.
 * Flags mismatch (>5% by default) or warning (2–5% by default) when scales diverge.
 */
export function compareScaleReadings(
  first: ScaleCheckSnapshot,
  second: ScaleCheckSnapshot,
  opts?: ScaleCheckOptions,
): ScaleCheckComparison | null {
  if (
    !Number.isFinite(first.valueMm) ||
    !Number.isFinite(second.valueMm) ||
    first.valueMm <= 0 ||
    second.valueMm <= 0
  ) {
    return null;
  }
  const warnPct = opts?.warnPct ?? 2;
  const failPct = opts?.failPct ?? 5;
  const meanMm = (first.valueMm + second.valueMm) * 0.5;
  const diffMm = Math.abs(second.valueMm - first.valueMm);
  const mismatchPct = (diffMm / meanMm) * 100;
  const scaleRatio = second.valueMm / first.valueMm;
  const status: ScaleCheckStatus =
    mismatchPct >= failPct ? 'mismatch' : mismatchPct >= warnPct ? 'warn' : 'match';
  const label = status === 'match' ? 'Match' : status === 'warn' ? 'Slight drift' : 'Mismatch';
  const message = `${label} (${mismatchPct.toFixed(1)}%, \u0394 ${diffMm.toFixed(2)} mm)`;
  return {
    first,
    second,
    meanMm,
    diffMm,
    mismatchPct,
    scaleRatio,
    status,
    message,
  };
}
