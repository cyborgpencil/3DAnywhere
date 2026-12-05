import { describe, expect, it } from 'vitest';
import { createStrokeOutlineFeatureLoader, loadStrokeOutlineFeature } from './strokeOutlineLoader';

describe('strokeOutlineLoader', () => {
  it('caches the loaded Stroke to outline chunk and retries on failure', async () => {
    let attempts = 0;
    const loader = createStrokeOutlineFeatureLoader(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('chunk error');
      return loadStrokeOutlineFeature();
    });

    await expect(loader.load()).rejects.toThrow('chunk error');
    expect(loader.getLoaded()).toBeNull();

    const mod = await loader.load();
    expect(typeof mod.StrokeOutlinePanel).toBe('function');
    expect(typeof mod.StrokeOutlineOverlay).toBe('function');
    expect(typeof mod.generateStrokeOutlines).toBe('function');
    expect(typeof mod.applyStrokeToOutline).toBe('function');
    expect(loader.getLoaded()).toBe(mod);

    const second = await loader.load();
    expect(second).toBe(mod);
    expect(attempts).toBe(2);
  });
});
