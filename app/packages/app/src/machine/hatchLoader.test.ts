import { describe, expect, it } from 'vitest';
import { createHatchFeatureLoader, loadHatchFeature } from './hatchLoader';

describe('hatchLoader', () => {
  it('caches the loaded Hatch fill chunk and retries on failure', async () => {
    let attempts = 0;
    const loader = createHatchFeatureLoader(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('chunk error');
      return loadHatchFeature();
    });

    await expect(loader.load()).rejects.toThrow('chunk error');
    expect(loader.getLoaded()).toBeNull();

    const mod = await loader.load();
    expect(typeof mod.HatchPanel).toBe('function');
    expect(typeof mod.HatchOverlay).toBe('function');
    expect(typeof mod.generateHatchForRegions).toBe('function');
    expect(typeof mod.applyHatchFill).toBe('function');
    expect(loader.getLoaded()).toBe(mod);

    const second = await loader.load();
    expect(second).toBe(mod);
    expect(attempts).toBe(2);
  });
});
