import { describe, expect, it } from 'vitest';
import { createMemoryStoragePersistence } from './persistence';
import {
  STORAGE_WARNING_THRESHOLD,
  checkStorageQuotaWarning,
  evaluateStorageQuota,
  formatStorageBytes,
  formatStorageQuotaSummary,
} from './storageQuotaWarning';

const MB = 1024 * 1024;

describe('storageQuotaWarning', () => {
  it('classifies usage below and at or above the 80% threshold', () => {
    const ok = evaluateStorageQuota({ usageBytes: 79 * MB, quotaBytes: 100 * MB });
    expect(ok).toEqual({
      level: 'ok',
      ratio: 0.79,
      percentUsed: 79,
      usageBytes: 79 * MB,
      quotaBytes: 100 * MB,
      remainingBytes: 21 * MB,
    });

    const atThreshold = evaluateStorageQuota(
      { usageBytes: 80 * MB, quotaBytes: 100 * MB },
      STORAGE_WARNING_THRESHOLD,
    );
    expect(atThreshold.level).toBe('warning');
    expect(atThreshold.percentUsed).toBe(80);
    expect(formatStorageQuotaSummary(atThreshold)).toBe('80.0 MB of 100.0 MB used');

    const overflow = evaluateStorageQuota({ usageBytes: 120 * MB, quotaBytes: 100 * MB });
    expect(overflow.level).toBe('warning');
    expect(overflow.ratio).toBe(1);
    expect(overflow.percentUsed).toBe(100);
    expect(overflow.remainingBytes).toBe(0);
  });

  it('returns unavailable for missing, zero, or invalid quota estimates', () => {
    expect(evaluateStorageQuota({ usageBytes: null, quotaBytes: null }).level).toBe('unavailable');
    expect(evaluateStorageQuota({ usageBytes: 10 * MB, quotaBytes: 0 }).level).toBe('unavailable');
    expect(evaluateStorageQuota({ usageBytes: Number.NaN, quotaBytes: 100 * MB }).level).toBe(
      'unavailable',
    );
    const unavailable = evaluateStorageQuota({ usageBytes: 5 * MB, quotaBytes: -1 });
    expect(unavailable.level).toBe('unavailable');
    expect(formatStorageQuotaSummary(unavailable)).toBe('Browser storage quota unavailable');
  });

  it('formats byte values and safely reads StoragePersistence estimates', async () => {
    expect(formatStorageBytes(512)).toBe('512 B');
    expect(formatStorageBytes(1536)).toBe('1.5 KB');
    expect(formatStorageBytes(84 * MB)).toBe('84.0 MB');
    expect(formatStorageBytes(2 * 1024 * MB)).toBe('2.00 GB');

    const persistence = createMemoryStoragePersistence({
      initialEstimate: { usageBytes: 84 * MB, quotaBytes: 100 * MB },
    });
    const status = await checkStorageQuotaWarning(persistence);
    expect(status.level).toBe('warning');
    expect(status.percentUsed).toBe(84);

    const throwing = {
      estimate: () => Promise.reject(new Error('denied')),
    };
    const safe = await checkStorageQuotaWarning(throwing);
    expect(safe.level).toBe('unavailable');
  });
});
