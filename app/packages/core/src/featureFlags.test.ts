import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_FEATURE_FLAGS,
  getFeatureFlagSnapshot,
  isFeatureEnabled,
  refreshFeatureFlagSnapshot,
  resetFeatureFlags,
  setFeatureFlagOverride,
} from './featureFlags';

describe('featureFlags frozen snapshot and overrides', () => {
  const storageMap = new Map<string, string>();
  const getItemSpy = vi.fn((key: string) => storageMap.get(key) ?? null);

  beforeEach(() => {
    storageMap.clear();
    getItemSpy.mockClear();
    resetFeatureFlags();
    vi.stubGlobal('localStorage', {
      getItem: getItemSpy,
      setItem: (k: string, v: string) => {
        storageMap.set(k, v);
      },
      removeItem: (k: string) => {
        storageMap.delete(k);
      },
      clear: () => {
        storageMap.clear();
      },
      key: () => null,
      length: 0,
    });
  });

  afterEach(() => {
    resetFeatureFlags();
    vi.unstubAllGlobals();
  });

  it('freezes the startup snapshot and avoids repeated localStorage/URL parsing when memoryFlagGuards is on', () => {
    storageMap.set('3da.flags.frameScheduler', '0');
    setFeatureFlagOverride('memoryFlagGuards', true);

    const snapshot = getFeatureFlagSnapshot();
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(isFeatureEnabled('frameScheduler')).toBe(false);

    const readsAfterSnapshot = getItemSpy.mock.calls.length;
    expect(readsAfterSnapshot).toBe(Object.keys(DEFAULT_FEATURE_FLAGS).length);

    // Mutating localStorage after boot has no effect while frozen, and causes 0 extra reads.
    storageMap.set('3da.flags.frameScheduler', '1');
    for (let i = 0; i < 500; i += 1) {
      expect(isFeatureEnabled('frameScheduler')).toBe(false);
    }
    expect(getItemSpy.mock.calls.length).toBe(readsAfterSnapshot);

    // Explicit test overrides still apply immediately.
    setFeatureFlagOverride('frameScheduler', true);
    expect(isFeatureEnabled('frameScheduler')).toBe(true);

    // Manual refresh reads updated storage when requested in tests.
    resetFeatureFlags();
    setFeatureFlagOverride('memoryFlagGuards', true);
    const refreshed = refreshFeatureFlagSnapshot();
    expect(Object.isFrozen(refreshed)).toBe(true);
    expect(isFeatureEnabled('frameScheduler')).toBe(true);
  });

  it('preserves legacy live parsing when memoryFlagGuards is overridden off', () => {
    setFeatureFlagOverride('memoryFlagGuards', false);
    storageMap.set('3da.flags.frameScheduler', '0');
    expect(isFeatureEnabled('frameScheduler')).toBe(false);

    storageMap.set('3da.flags.frameScheduler', '1');
    expect(isFeatureEnabled('frameScheduler')).toBe(true);
  });
});
