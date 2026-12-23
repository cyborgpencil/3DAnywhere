import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_FEATURE_FLAGS,
  FEATURE_FLAG_METADATA,
  getFeatureFlagSnapshot,
  isFeatureEnabled,
  refreshFeatureFlagSnapshot,
  resetFeatureFlags,
  setFeatureFlagOverride,
  type FeatureFlagKey,
} from './featureFlags';

describe('featureFlags frozen snapshot, metadata, and overrides', () => {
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

  it('freezes the startup snapshot and avoids repeated localStorage/URL parsing', () => {
    storageMap.set('3da.flags.parametricDagTopo', '0');

    const snapshot = getFeatureFlagSnapshot();
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(isFeatureEnabled('parametricDagTopo')).toBe(false);

    const readsAfterSnapshot = getItemSpy.mock.calls.length;
    expect(readsAfterSnapshot).toBe(Object.keys(DEFAULT_FEATURE_FLAGS).length);

    // Mutating localStorage after boot has no effect while frozen, and causes 0 extra reads.
    storageMap.set('3da.flags.parametricDagTopo', '1');
    for (let i = 0; i < 500; i += 1) {
      expect(isFeatureEnabled('parametricDagTopo')).toBe(false);
    }
    expect(getItemSpy.mock.calls.length).toBe(readsAfterSnapshot);

    // Explicit test overrides still apply immediately.
    setFeatureFlagOverride('parametricDagTopo', true);
    expect(isFeatureEnabled('parametricDagTopo')).toBe(true);

    // Manual refresh reads updated storage when requested in tests.
    resetFeatureFlags();
    const refreshed = refreshFeatureFlagSnapshot();
    expect(Object.isFrozen(refreshed)).toBe(true);
    expect(isFeatureEnabled('parametricDagTopo')).toBe(true);
  });

  it('caps active flags at 23 (default-ON <= 13) and assigns valid expiry metadata to every flag', () => {
    const keys = Object.keys(DEFAULT_FEATURE_FLAGS) as FeatureFlagKey[];
    expect(keys.length).toBeLessThanOrEqual(23);
    expect(DEFAULT_FEATURE_FLAGS.paramBearingsGears).toBe(true);
    expect(DEFAULT_FEATURE_FLAGS.photoTrace).toBe(true);
    expect(DEFAULT_FEATURE_FLAGS.renderMode).toBe(true);
    expect(DEFAULT_FEATURE_FLAGS.carveraLink).toBe(false);
    expect(DEFAULT_FEATURE_FLAGS.carveraWifiBridge).toBe(false);
    expect(DEFAULT_FEATURE_FLAGS.camDirectSend).toBe(false);
    expect(DEFAULT_FEATURE_FLAGS.electronicsMode).toBe(false);
    const defaultOn = keys.filter((k) => DEFAULT_FEATURE_FLAGS[k]);
    expect(defaultOn.length).toBeLessThanOrEqual(13);
    expect(Object.keys(FEATURE_FLAG_METADATA).sort()).toEqual([...keys].sort());

    for (const key of keys) {
      const meta = FEATURE_FLAG_METADATA[key];
      expect(meta.defaultEnabled).toBe(DEFAULT_FEATURE_FLAGS[key]);
      expect(meta.expiresOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(Date.parse(meta.expiresOn))).toBe(false);
      expect(meta.reason.trim().length).toBeGreaterThan(0);
    }
  });
});
