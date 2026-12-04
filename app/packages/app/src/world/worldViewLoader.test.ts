import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createWorldViewLoader,
  getLoadedWorldView,
  loadWorldView,
  scheduleWorldViewPreload,
  type IdlePreloadHost,
  type WorldViewModule,
} from './worldViewLoader';

describe('worldViewLoader', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves the 3D view module once, caches the promise, and notifies subscribers', async () => {
    const fakeMod = { WorldViewCanvas: vi.fn() } as unknown as WorldViewModule;
    let resolveLoad!: (mod: WorldViewModule) => void;
    const importer = vi.fn(
      () =>
        new Promise<WorldViewModule>((resolve) => {
          resolveLoad = resolve;
        }),
    );

    const loader = createWorldViewLoader(importer);
    const listener = vi.fn();
    const removedListener = vi.fn();
    loader.subscribe(listener);
    const unsubscribe = loader.subscribe(removedListener);
    unsubscribe();

    expect(loader.getLoaded()).toBeNull();

    const p1 = loader.load();
    const p2 = loader.load();
    expect(p1).toBe(p2);
    expect(importer).toHaveBeenCalledTimes(1);
    expect(listener).not.toHaveBeenCalled();

    resolveLoad(fakeMod);
    expect(await p1).toBe(fakeMod);
    expect(await p2).toBe(fakeMod);
    expect(loader.getLoaded()).toBe(fakeMod);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(removedListener).not.toHaveBeenCalled();

    const p3 = loader.load();
    expect(p3).toBe(p1);
    expect(await p3).toBe(fakeMod);
    expect(importer).toHaveBeenCalledTimes(1);
  });

  it('clears the cached promise on failure so a subsequent load retries', async () => {
    const fakeMod = { WorldViewCanvas: vi.fn() } as unknown as WorldViewModule;
    const importer = vi
      .fn<() => Promise<WorldViewModule>>()
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(fakeMod);

    const loader = createWorldViewLoader(importer);
    const listener = vi.fn();
    loader.subscribe(listener);

    await expect(loader.load()).rejects.toThrow('network down');
    expect(loader.getLoaded()).toBeNull();
    expect(listener).not.toHaveBeenCalled();

    await expect(loader.load()).resolves.toBe(fakeMod);
    expect(loader.getLoaded()).toBe(fakeMod);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(importer).toHaveBeenCalledTimes(2);
  });

  it('schedules idle preload with requestIdleCallback and cancels timer or idle handle on cleanup', () => {
    vi.useFakeTimers();
    const preload = vi.fn<() => Promise<unknown>>(() => Promise.reject(new Error('ignored')));
    const idleCallbacks: Array<() => void> = [];
    const requestIdleCallback = vi.fn((cb: () => void) => {
      idleCallbacks.push(cb);
      return 42;
    });
    const cancelIdleCallback = vi.fn();
    const host: IdlePreloadHost = { requestIdleCallback, cancelIdleCallback };

    const cleanup = scheduleWorldViewPreload(preload, 2500, host);
    vi.advanceTimersByTime(2499);
    expect(requestIdleCallback).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(requestIdleCallback).toHaveBeenCalledTimes(1);
    expect(preload).not.toHaveBeenCalled();

    idleCallbacks[0]?.();
    expect(preload).toHaveBeenCalledTimes(1);
    cleanup();
    expect(cancelIdleCallback).not.toHaveBeenCalled();

    // Cleanup cancels an un-fired idle handle
    preload.mockClear();
    requestIdleCallback.mockClear();
    const cleanupIdle = scheduleWorldViewPreload(preload, 500, host);
    vi.advanceTimersByTime(500);
    expect(requestIdleCallback).toHaveBeenCalledTimes(1);
    cleanupIdle();
    expect(cancelIdleCallback).toHaveBeenCalledWith(42);
    expect(preload).not.toHaveBeenCalled();
  });

  it('falls back to setTimeout when requestIdleCallback is unavailable and cancels before firing', () => {
    vi.useFakeTimers();
    const preload = vi.fn<() => Promise<unknown>>(() => Promise.resolve());
    const host: IdlePreloadHost = {};

    const cleanupEarly = scheduleWorldViewPreload(preload, 1000, host);
    vi.advanceTimersByTime(500);
    cleanupEarly();
    vi.advanceTimersByTime(1000);
    expect(preload).not.toHaveBeenCalled();

    scheduleWorldViewPreload(preload, 1000, host);
    vi.advanceTimersByTime(999);
    expect(preload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(preload).toHaveBeenCalledTimes(1);
  });

  it('loads and caches the real lazy 3D view feature module', async () => {
    const p1 = loadWorldView();
    const p2 = loadWorldView();
    expect(p1).toBe(p2);

    const mod = await p1;
    expect(await p2).toBe(mod);
    expect(getLoadedWorldView()).toBe(mod);
    expect(typeof mod.WorldViewCanvas).toBe('function');
    expect(typeof mod.pickWorldSolid).toBe('function');
    expect(typeof mod.boxSelectWorldSolids).toBe('function');
    expect(typeof mod.computeGizmoScreenLayout).toBe('function');
    expect(typeof mod.computeGizmoDragDelta).toBe('function');
    expect(typeof mod.computeGizmoHandleStartHit).toBe('function');
    expect(typeof mod.computeSelectionPivot).toBe('function');
    expect(typeof mod.resolveSnapStepMm).toBe('function');
    expect(typeof mod.pickGizmoHandle).toBe('function');
    expect(typeof mod.screenRayAt).toBe('function');
    expect(typeof mod.buildGizmoAnchors).toBe('function');
    expect(typeof mod.buildGizmoLabels).toBe('function');
    expect(typeof mod.buildMoveReadout).toBe('function');
  });
});
