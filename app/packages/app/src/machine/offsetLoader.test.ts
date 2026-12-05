import { describe, expect, it } from 'vitest';
import { createOffsetFeatureLoader, loadOffsetFeature } from './offsetLoader';

describe('offsetLoader', () => {
  it('caches the loaded Offset chunk and retries on failure', async () => {
    let attempts = 0;
    const loader = createOffsetFeatureLoader(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('chunk error');
      return loadOffsetFeature();
    });

    await expect(loader.load()).rejects.toThrow('chunk error');
    expect(loader.getLoaded()).toBeNull();

    const mod = await loader.load();
    expect(typeof mod.OffsetPanel).toBe('function');
    expect(typeof mod.OffsetOverlay).toBe('function');
    expect(typeof mod.offsetProfileRegions).toBe('function');
    expect(typeof mod.applyOffsetRegions).toBe('function');
    expect(loader.getLoaded()).toBe(mod);

    const second = await loader.load();
    expect(second).toBe(mod);
    expect(attempts).toBe(2);
  });
});
