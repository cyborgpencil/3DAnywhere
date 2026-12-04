import { describe, expect, it, vi } from 'vitest';
import {
  BOOLEAN_FEATURE_IDLE_PRELOAD_DELAY_MS,
  createBooleanFeatureLoader,
  loadBooleanFeature,
  scheduleBooleanFeaturePreload,
} from './booleanFeatureLoader';

describe('booleanFeatureLoader', () => {
  it('caches a resolved dynamic import and retries after failure', async () => {
    const fakeMod = { dummy: true } as unknown as Awaited<ReturnType<typeof loadBooleanFeature>>;
    const importer = vi
      .fn<() => Promise<typeof fakeMod>>()
      .mockRejectedValueOnce(new Error('network blip'))
      .mockResolvedValueOnce(fakeMod);
    const loader = createBooleanFeatureLoader(importer);

    await expect(loader.load()).rejects.toThrow('network blip');
    expect(loader.getLoaded()).toBeNull();

    const first = loader.load();
    const second = loader.load();
    expect(first).toBe(second);
    expect(await first).toBe(fakeMod);
    expect(loader.getLoaded()).toBe(fakeMod);
    expect(importer).toHaveBeenCalledTimes(2);
  });

  it('schedules idle preload and cancels cleanly', () => {
    vi.useFakeTimers();
    try {
      const preload = vi.fn<() => Promise<void>>(() => Promise.resolve());
      const cancel = scheduleBooleanFeaturePreload(preload, BOOLEAN_FEATURE_IDLE_PRELOAD_DELAY_MS);
      cancel();
      vi.advanceTimersByTime(BOOLEAN_FEATURE_IDLE_PRELOAD_DELAY_MS + 100);
      expect(preload).not.toHaveBeenCalled();

      scheduleBooleanFeaturePreload(preload, 50);
      vi.advanceTimersByTime(60);
      expect(preload).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('loads the real lazy boolean feature chunk cleanly', async () => {
    const mod = await loadBooleanFeature();
    expect(typeof mod.BooleanPanel).toBe('function');
    expect(typeof mod.applyBooleanDraft).toBe('function');
  }, 15_000);
});
