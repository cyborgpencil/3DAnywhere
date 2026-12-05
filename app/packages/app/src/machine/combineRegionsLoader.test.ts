import { describe, expect, it } from 'vitest';
import {
  createCombineRegionsFeatureLoader,
  loadCombineRegionsFeature,
} from './combineRegionsLoader';

describe('combineRegionsLoader', () => {
  it('caches the loaded Combine regions chunk and retries on failure', async () => {
    let attempts = 0;
    const loader = createCombineRegionsFeatureLoader(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('chunk error');
      return loadCombineRegionsFeature();
    });

    await expect(loader.load()).rejects.toThrow('chunk error');
    expect(loader.getLoaded()).toBeNull();

    const mod = await loader.load();
    expect(typeof mod.CombineRegionsPanel).toBe('function');
    expect(typeof mod.CombineRegionsOverlay).toBe('function');
    expect(typeof mod.combineProfileRegions).toBe('function');
    expect(typeof mod.applyCombineRegions).toBe('function');
    expect(loader.getLoaded()).toBe(mod);

    const second = await loader.load();
    expect(second).toBe(mod);
    expect(attempts).toBe(2);
  });
});
