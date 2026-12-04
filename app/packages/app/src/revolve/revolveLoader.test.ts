import { describe, expect, it, vi } from 'vitest';
import { createRevolveFeatureLoader, type RevolveFeatureModule } from './revolveLoader';

describe('revolveLoader', () => {
  it('caches the dynamic import promise and clears it on failure for retry', async () => {
    const fakeMod = { applyRevolveDraft: vi.fn() } as unknown as RevolveFeatureModule;
    let resolveLoad!: (mod: RevolveFeatureModule) => void;
    const pendingImporter = vi.fn(
      () =>
        new Promise<RevolveFeatureModule>((resolve) => {
          resolveLoad = resolve;
        }),
    );

    const cached = createRevolveFeatureLoader(pendingImporter);
    expect(cached.getLoaded()).toBeNull();
    const p1 = cached.load();
    const p2 = cached.load();
    expect(p1).toBe(p2);
    expect(pendingImporter).toHaveBeenCalledTimes(1);
    resolveLoad(fakeMod);
    expect(await p1).toBe(fakeMod);
    expect(cached.getLoaded()).toBe(fakeMod);

    const retryImporter = vi
      .fn<() => Promise<RevolveFeatureModule>>()
      .mockRejectedValueOnce(new Error('chunk failed'))
      .mockResolvedValueOnce(fakeMod);
    const retrier = createRevolveFeatureLoader(retryImporter);
    await expect(retrier.load()).rejects.toThrow('chunk failed');
    expect(retrier.getLoaded()).toBeNull();
    await expect(retrier.load()).resolves.toBe(fakeMod);
    expect(retrier.getLoaded()).toBe(fakeMod);
    expect(retryImporter).toHaveBeenCalledTimes(2);
  });
});
