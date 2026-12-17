import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AI_PACK_META,
  PHOTO_TRACE_AI_CACHE,
  inspectAiModelPack,
  installAiModelPack,
  loadCachedAiModelPack,
  removeAiModelPack,
} from './photoTraceAiPack';

describe('photoTraceAiPack Cache Storage lifecycle', () => {
  const storageMap = new Map<string, string>();
  const cacheBuckets = new Map<string, Map<string, string>>();

  beforeEach(() => {
    storageMap.clear();
    cacheBuckets.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => storageMap.get(k) ?? null,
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
    vi.stubGlobal('caches', {
      open: (name: string) => {
        let map = cacheBuckets.get(name);
        if (!map) {
          map = new Map<string, string>();
          cacheBuckets.set(name, map);
        }
        const bucket = map;
        return Promise.resolve({
          match: (url: string) => {
            const body = bucket.get(url);
            return Promise.resolve(body ? new Response(body, { status: 200 }) : undefined);
          },
          put: async (url: string, res: Response) => {
            bucket.set(url, await res.text());
          },
        });
      },
      delete: (name: string) => Promise.resolve(cacheBuckets.delete(name)),
    });
  });

  afterEach(async () => {
    await removeAiModelPack();
    vi.unstubAllGlobals();
  });

  it('starts uninstalled, installs priors into Cache Storage on demand, loads offline, and removes cleanly', async () => {
    const initial = await inspectAiModelPack();
    expect(initial.status).toBe('not-installed');
    expect(await loadCachedAiModelPack()).toBeNull();

    const installed = await installAiModelPack({
      fetcher: () => Promise.resolve({ chromaWeight: 1.45, smoothPasses: 2 }),
    });
    expect(installed.status).toBe('installed');
    expect(installed.version).toBe(AI_PACK_META.version);
    expect(cacheBuckets.has(PHOTO_TRACE_AI_CACHE)).toBe(true);

    const inspected = await inspectAiModelPack();
    expect(inspected.status).toBe('installed');
    expect(inspected.cachedAtIso).toBeTruthy();

    const priors = await loadCachedAiModelPack();
    expect(priors?.chromaWeight).toBe(1.45);
    expect(priors?.id).toBe(AI_PACK_META.id);

    const removed = await removeAiModelPack();
    expect(removed.status).toBe('not-installed');
    expect(cacheBuckets.has(PHOTO_TRACE_AI_CACHE)).toBe(false);
    expect(await loadCachedAiModelPack()).toBeNull();
  });
});
