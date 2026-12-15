import type { StorageEstimate, StoragePersistence } from './types';

/** Default storage warning trigger at 80% of browser quota (`navigator.storage.estimate()`). */
export const STORAGE_WARNING_THRESHOLD = 0.8;

/** Elevated threshold (95%) at which a previously dismissed warning alerts again. */
export const STORAGE_CRITICAL_THRESHOLD = 0.95;

export type StorageQuotaLevel = 'ok' | 'warning' | 'unavailable';

export type StorageQuotaStatus = {
  readonly level: StorageQuotaLevel;
  readonly ratio: number | null;
  readonly percentUsed: number | null;
  readonly usageBytes: number | null;
  readonly quotaBytes: number | null;
  readonly remainingBytes: number | null;
};

function isFiniteNonNegative(value: number | null): value is number {
  return value !== null && Number.isFinite(value) && value >= 0;
}

/** Evaluates a `{ usageBytes, quotaBytes }` reading against `threshold` (default `0.8`). */
export function evaluateStorageQuota(
  estimate: StorageEstimate,
  threshold = STORAGE_WARNING_THRESHOLD,
): StorageQuotaStatus {
  const { usageBytes, quotaBytes } = estimate;
  if (
    !isFiniteNonNegative(usageBytes) ||
    quotaBytes === null ||
    !Number.isFinite(quotaBytes) ||
    quotaBytes <= 0
  ) {
    return {
      level: 'unavailable',
      ratio: null,
      percentUsed: null,
      usageBytes: isFiniteNonNegative(usageBytes) ? usageBytes : null,
      quotaBytes:
        quotaBytes !== null && Number.isFinite(quotaBytes) && quotaBytes > 0 ? quotaBytes : null,
      remainingBytes: null,
    };
  }
  const safeUsage = Math.max(0, usageBytes);
  const clampedRatio = Math.min(1, Math.max(0, safeUsage / quotaBytes));
  const percentUsed = Math.round(clampedRatio * 100);
  const level: StorageQuotaLevel = clampedRatio >= threshold ? 'warning' : 'ok';
  return {
    level,
    ratio: clampedRatio,
    percentUsed,
    usageBytes: safeUsage,
    quotaBytes,
    remainingBytes: Math.max(0, quotaBytes - safeUsage),
  };
}

/** Formats byte counts into compact human-readable strings (`B`, `KB`, `MB`, `GB`). */
export function formatStorageBytes(bytes: number | null): string {
  if (!isFiniteNonNegative(bytes)) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${String(Math.round(bytes))} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(1)} KB`;
  }
  const mb = kb / 1024;
  if (mb < 1024) {
    return `${mb.toFixed(1)} MB`;
  }
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

/** Builds a concise usage summary such as `"84.0 MB of 100.0 MB used"`. */
export function formatStorageQuotaSummary(status: StorageQuotaStatus): string {
  if (status.usageBytes === null || status.quotaBytes === null) {
    return 'Browser storage quota unavailable';
  }
  return `${formatStorageBytes(status.usageBytes)} of ${formatStorageBytes(status.quotaBytes)} used`;
}

/** Reads `persistence.estimate()` safely and classifies against `threshold` (never throws). */
export async function checkStorageQuotaWarning(
  persistence: Pick<StoragePersistence, 'estimate'>,
  threshold = STORAGE_WARNING_THRESHOLD,
): Promise<StorageQuotaStatus> {
  try {
    const estimate = await persistence.estimate();
    return evaluateStorageQuota(estimate, threshold);
  } catch {
    return {
      level: 'unavailable',
      ratio: null,
      percentUsed: null,
      usageBytes: null,
      quotaBytes: null,
      remainingBytes: null,
    };
  }
}
