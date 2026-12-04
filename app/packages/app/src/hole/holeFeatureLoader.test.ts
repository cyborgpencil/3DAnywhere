import { describe, expect, it, vi } from 'vitest';
import { createHoleFeatureLoader, type HoleFeatureModule } from './holeFeatureLoader';

describe('holeFeatureLoader', () => {
  it('caches the loaded module and retries after a failure', async () => {
    const fakeMod = { HolePanel: () => null } as unknown as HoleFeatureModule;
    let attempt = 0;
    const importer = vi.fn(() => {
      attempt += 1;
      if (attempt === 1) {
        return Promise.reject(new Error('network hiccup'));
      }
      return Promise.resolve(fakeMod);
    });
    const loader = createHoleFeatureLoader(importer);

    await expect(loader.load()).rejects.toThrow('network hiccup');
    expect(loader.getLoaded()).toBeNull();

    const first = await loader.load();
    const second = await loader.load();
    expect(first).toBe(fakeMod);
    expect(second).toBe(fakeMod);
    expect(loader.getLoaded()).toBe(fakeMod);
    expect(importer).toHaveBeenCalledTimes(2);
  });
});
