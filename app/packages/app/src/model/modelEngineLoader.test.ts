import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IdlePreloadHost } from '../world/worldViewLoader';
import {
  createModelEngineLoader,
  getLoadedModelEngine,
  loadModelEngine,
  scheduleModelEnginePreload,
  type ModelEngineModule,
} from './modelEngineLoader';

describe('modelEngineLoader', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('caches the dynamic import promise and clears it on failure for retry', async () => {
    const fakeMod = { createOcctAppKernel: vi.fn() } as unknown as ModelEngineModule;
    let resolveLoad!: (mod: ModelEngineModule) => void;
    const pendingImporter = vi.fn(
      () =>
        new Promise<ModelEngineModule>((resolve) => {
          resolveLoad = resolve;
        }),
    );

    const cached = createModelEngineLoader(pendingImporter);
    expect(cached.getLoaded()).toBeNull();
    const p1 = cached.load();
    const p2 = cached.load();
    expect(p1).toBe(p2);
    expect(pendingImporter).toHaveBeenCalledTimes(1);
    resolveLoad(fakeMod);
    expect(await p1).toBe(fakeMod);
    expect(cached.getLoaded()).toBe(fakeMod);

    const retryImporter = vi
      .fn<() => Promise<ModelEngineModule>>()
      .mockRejectedValueOnce(new Error('chunk failed'))
      .mockResolvedValueOnce(fakeMod);
    const retrier = createModelEngineLoader(retryImporter);
    await expect(retrier.load()).rejects.toThrow('chunk failed');
    expect(retrier.getLoaded()).toBeNull();
    await expect(retrier.load()).resolves.toBe(fakeMod);
    expect(retrier.getLoaded()).toBe(fakeMod);
    expect(retryImporter).toHaveBeenCalledTimes(2);
  });

  it('schedules idle preload via requestIdleCallback with cleanup', () => {
    vi.useFakeTimers();
    const preload = vi.fn<() => Promise<unknown>>(() => Promise.resolve());
    const idleCallbacks: Array<() => void> = [];
    const requestIdleCallback = vi.fn((cb: () => void) => {
      idleCallbacks.push(cb);
      return 19;
    });
    const cancelIdleCallback = vi.fn();
    const host: IdlePreloadHost = { requestIdleCallback, cancelIdleCallback };

    const cancelTimer = scheduleModelEnginePreload(preload, 2000, host);
    vi.advanceTimersByTime(900);
    cancelTimer();
    vi.advanceTimersByTime(1500);
    expect(requestIdleCallback).not.toHaveBeenCalled();

    const cancelIdle = scheduleModelEnginePreload(preload, 2000, host);
    vi.advanceTimersByTime(2000);
    expect(requestIdleCallback).toHaveBeenCalledTimes(1);
    idleCallbacks[0]?.();
    expect(preload).toHaveBeenCalledTimes(1);
    cancelIdle();
  });

  it('loads and caches the real modelEngineFeature module', async () => {
    const p1 = loadModelEngine();
    const p2 = loadModelEngine();
    expect(p1).toBe(p2);

    const mod = await p1;
    expect(getLoadedModelEngine()).toBe(mod);
    expect(typeof mod.createOcctAppKernel).toBe('function');
    expect(typeof mod.prepareKernelInput).toBe('function');
  });
});
