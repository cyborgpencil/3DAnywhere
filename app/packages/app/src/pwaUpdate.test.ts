// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { formatAppVersion } from './appVersion';
import {
  createPwaUpdateController,
  defaultSaveBeforeReload,
  type RegisterSwCallbacks,
  type RegisterSwFn,
} from './pwaUpdate';

function createHarness(saveImpl?: () => Promise<void>) {
  let capturedCallbacks: RegisterSwCallbacks | undefined;
  const updateSw = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const registerSW = vi.fn<RegisterSwFn>((options) => {
    capturedCallbacks = options;
    return updateSw;
  });
  const saveBeforeReload = vi.fn<() => Promise<void>>(saveImpl ?? (() => Promise.resolve()));
  const reload = vi.fn<() => void>();

  const controller = createPwaUpdateController({
    registerSW,
    saveBeforeReload,
    reload,
  });

  return {
    controller,
    registerSW,
    updateSw,
    saveBeforeReload,
    reload,
    callbacks: () => {
      if (!capturedCallbacks) {
        throw new Error('registerSW was not called');
      }
      return capturedCallbacks;
    },
  };
}

describe('createPwaUpdateController', () => {
  it('registers SW once, never auto-reloads, saves before reload, retries on save failure, dismisses, and handles offlineReady', async () => {
    // 1. Starts idle, registers once with immediate:true
    const h1 = createHarness();
    expect(h1.controller.getSnapshot()).toEqual({
      status: 'idle',
      offlineReady: false,
      errorMessage: null,
    });
    h1.controller.start();
    h1.controller.start();
    expect(h1.registerSW).toHaveBeenCalledTimes(1);
    expect(h1.callbacks().immediate).toBe(true);
    expect(h1.reload).not.toHaveBeenCalled();

    // 2. Shows Update available on onNeedRefresh without reloading mid-edit
    const h2 = createHarness();
    const listener = vi.fn();
    const unsubscribe = h2.controller.subscribe(listener);
    h2.controller.start();
    h2.callbacks().onNeedRefresh?.();
    expect(h2.controller.getSnapshot()).toEqual({
      status: 'available',
      offlineReady: false,
      errorMessage: null,
    });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(h2.reload).not.toHaveBeenCalled();
    expect(h2.saveBeforeReload).not.toHaveBeenCalled();
    expect(h2.updateSw).not.toHaveBeenCalled();
    unsubscribe();

    // 3. Saves before activating SW and reloads only after onNeedReload fires
    const order3: string[] = [];
    let resolveSave!: () => void;
    const h3 = createHarness(
      () =>
        new Promise<void>((resolve) => {
          order3.push('save:start');
          resolveSave = () => {
            order3.push('save:end');
            resolve();
          };
        }),
    );
    h3.updateSw.mockImplementation(() => {
      order3.push('updateSw');
      return Promise.resolve();
    });
    h3.reload.mockImplementation(() => {
      order3.push('reload');
    });
    h3.controller.start();
    h3.callbacks().onNeedRefresh?.();
    const acceptPromise = h3.controller.acceptUpdate();
    expect(h3.controller.getSnapshot().status).toBe('applying');
    expect(h3.updateSw).not.toHaveBeenCalled();
    expect(h3.reload).not.toHaveBeenCalled();
    void h3.controller.acceptUpdate();
    expect(h3.saveBeforeReload).toHaveBeenCalledTimes(1);
    resolveSave();
    await acceptPromise;
    expect(h3.updateSw).toHaveBeenCalledWith(true);
    expect(h3.reload).not.toHaveBeenCalled();
    h3.callbacks().onNeedReload?.();
    h3.callbacks().onNeedReload?.();
    expect(h3.reload).toHaveBeenCalledTimes(1);
    expect(order3).toEqual(['save:start', 'save:end', 'updateSw', 'reload']);

    // 4. Does not reload on unsolicited onNeedReload; saves first when accepted
    const order4: string[] = [];
    const h4 = createHarness(() => {
      order4.push('save');
      return Promise.resolve();
    });
    h4.reload.mockImplementation(() => {
      order4.push('reload');
    });
    h4.controller.start();
    h4.callbacks().onNeedReload?.();
    expect(h4.reload).not.toHaveBeenCalled();
    expect(h4.controller.getSnapshot().status).toBe('available');
    await h4.controller.acceptUpdate();
    expect(h4.updateSw).not.toHaveBeenCalled();
    expect(h4.reload).toHaveBeenCalledTimes(1);
    expect(order4).toEqual(['save', 'reload']);

    // 5. Keeps prompt open with error on save failure and allows retry
    let shouldFail = true;
    const h5 = createHarness(() =>
      shouldFail ? Promise.reject(new Error('disk full')) : Promise.resolve(),
    );
    h5.controller.start();
    h5.callbacks().onNeedRefresh?.();
    await h5.controller.acceptUpdate();
    expect(h5.controller.getSnapshot().status).toBe('available');
    expect(h5.controller.getSnapshot().errorMessage).toContain('Could not save');
    expect(h5.updateSw).not.toHaveBeenCalled();
    expect(h5.reload).not.toHaveBeenCalled();
    shouldFail = false;
    await h5.controller.acceptUpdate();
    expect(h5.updateSw).toHaveBeenCalledTimes(1);
    h5.callbacks().onNeedReload?.();
    expect(h5.reload).toHaveBeenCalledTimes(1);

    // 6. Dismisses without saving/reloading and re-shows on later onNeedRefresh
    const h6 = createHarness();
    h6.controller.start();
    h6.callbacks().onNeedRefresh?.();
    h6.controller.dismissUpdate();
    expect(h6.controller.getSnapshot().status).toBe('dismissed');
    expect(h6.saveBeforeReload).not.toHaveBeenCalled();
    expect(h6.reload).not.toHaveBeenCalled();
    h6.callbacks().onNeedRefresh?.();
    expect(h6.controller.getSnapshot().status).toBe('available');

    // 7. Marks offlineReady and ignores registration errors
    const h7 = createHarness();
    h7.controller.start();
    h7.callbacks().onOfflineReady?.();
    h7.callbacks().onRegisterError?.(new Error('offline registration failed'));
    expect(h7.controller.getSnapshot()).toEqual({
      status: 'idle',
      offlineReady: true,
      errorMessage: null,
    });
    expect(h7.reload).not.toHaveBeenCalled();

    // 8. defaultSaveBeforeReload resolves
    await expect(defaultSaveBeforeReload()).resolves.toBeUndefined();
  });

  it('triggers on-load and throttled registration.update() on focus, visibilitychange, online, and 3m interval', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(100_000);
      const update = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
      const h = createHarness();
      h.controller.start();
      h.callbacks().onRegisteredSW?.('/sw.js', { update } as unknown as ServiceWorkerRegistration);

      // On-load immediate update check
      expect(update).toHaveBeenCalledTimes(1);

      // Within 30 s window: throttled
      vi.setSystemTime(110_000);
      window.dispatchEvent(new Event('online'));
      expect(update).toHaveBeenCalledTimes(1);

      // After 30 s: visibilitychange visible triggers update()
      vi.setSystemTime(135_000);
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
      expect(update).toHaveBeenCalledTimes(2);
      expect(h.reload).not.toHaveBeenCalled();

      // After another 30 s: window focus triggers update()
      vi.setSystemTime(170_000);
      window.dispatchEvent(new Event('focus'));
      expect(update).toHaveBeenCalledTimes(3);

      // After another 30 s: online triggers update()
      vi.setSystemTime(205_000);
      window.dispatchEvent(new Event('online'));
      expect(update).toHaveBeenCalledTimes(4);

      // Periodic 3-minute interval triggers update() when visible
      vi.advanceTimersByTime(180_000);
      expect(update).toHaveBeenCalledTimes(5);
      expect(h.reload).not.toHaveBeenCalled();

      h.controller.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('surfaces waiting SW on registration, checks on demand, and reloads once on controllerchange after accept', async () => {
    const swEvents = new EventTarget();
    const prevDescriptor = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: swEvents,
    });
    try {
      const update = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
      const h = createHarness();
      h.controller.start();
      h.callbacks().onRegisteredSW?.('/sw.js', {
        update,
        waiting: {} as ServiceWorker,
      } as unknown as ServiceWorkerRegistration);

      expect(h.controller.getSnapshot().status).toBe('available');
      await h.controller.checkForUpdate();
      expect(update).toHaveBeenCalledTimes(2);

      // Unsolicited controllerchange before accept does not reload mid-edit
      swEvents.dispatchEvent(new Event('controllerchange'));
      expect(h.reload).not.toHaveBeenCalled();

      await h.controller.acceptUpdate();
      expect(h.reload).toHaveBeenCalledTimes(1);
      h.controller.dispose();
    } finally {
      if (prevDescriptor) {
        Object.defineProperty(navigator, 'serviceWorker', prevDescriptor);
      } else {
        delete (navigator as { serviceWorker?: unknown }).serviceWorker;
      }
    }
    expect(formatAppVersion('0.0.0', 'abc1234')).toBe('0.0.0 (abc1234)');
    expect(formatAppVersion('0.0.0', 'abc1234', '295')).toBe('0.0.0 (#295 · abc1234)');
  });
});
