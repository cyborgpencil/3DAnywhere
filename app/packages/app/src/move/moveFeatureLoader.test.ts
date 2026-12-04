import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IdlePreloadHost } from '../world/worldViewLoader';
import {
  createMoveFeatureLoader,
  getLoadedMoveFeature,
  loadMoveFeature,
  scheduleMoveFeaturePreload,
  type MoveFeatureModule,
} from './moveFeatureLoader';

describe('moveFeatureLoader', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('caches the dynamic import promise and clears it on failure for retry', async () => {
    const fakeMod = { applyMoveDelta: vi.fn() } as unknown as MoveFeatureModule;
    let resolveLoad!: (mod: MoveFeatureModule) => void;
    const pendingImporter = vi.fn(
      () =>
        new Promise<MoveFeatureModule>((resolve) => {
          resolveLoad = resolve;
        }),
    );

    const cached = createMoveFeatureLoader(pendingImporter);
    expect(cached.getLoaded()).toBeNull();
    const p1 = cached.load();
    const p2 = cached.load();
    expect(p1).toBe(p2);
    expect(pendingImporter).toHaveBeenCalledTimes(1);
    resolveLoad(fakeMod);
    expect(await p1).toBe(fakeMod);
    expect(cached.getLoaded()).toBe(fakeMod);

    const retryImporter = vi
      .fn<() => Promise<MoveFeatureModule>>()
      .mockRejectedValueOnce(new Error('chunk failed'))
      .mockResolvedValueOnce(fakeMod);
    const retrier = createMoveFeatureLoader(retryImporter);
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
      return 11;
    });
    const cancelIdleCallback = vi.fn();
    const host: IdlePreloadHost = { requestIdleCallback, cancelIdleCallback };

    const cancelTimer = scheduleMoveFeaturePreload(preload, 1500, host);
    vi.advanceTimersByTime(700);
    cancelTimer();
    vi.advanceTimersByTime(1000);
    expect(requestIdleCallback).not.toHaveBeenCalled();

    const cancelIdle = scheduleMoveFeaturePreload(preload, 1500, host);
    vi.advanceTimersByTime(1500);
    expect(requestIdleCallback).toHaveBeenCalledTimes(1);
    idleCallbacks[0]?.();
    expect(preload).toHaveBeenCalledTimes(1);
    cancelIdle();
  });

  it('loads and caches the real moveFeature module', async () => {
    const p1 = loadMoveFeature();
    const p2 = loadMoveFeature();
    expect(p1).toBe(p2);

    const mod = await p1;
    expect(getLoadedMoveFeature()).toBe(mod);
    expect(typeof mod.applyMoveDelta).toBe('function');
    expect(typeof mod.applyGizmoMoveDelta).toBe('function');
    expect(typeof mod.draftToWorldDelta).toBe('function');
  });
});
