// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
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
  it('starts idle, registers SW once with immediate:true, and never auto-reloads', () => {
    const h = createHarness();
    expect(h.controller.getSnapshot()).toEqual({
      status: 'idle',
      offlineReady: false,
      errorMessage: null,
    });

    h.controller.start();
    h.controller.start();

    expect(h.registerSW).toHaveBeenCalledTimes(1);
    expect(h.callbacks().immediate).toBe(true);
    expect(h.reload).not.toHaveBeenCalled();
  });

  it('shows Update available on onNeedRefresh without reloading mid-edit', () => {
    const h = createHarness();
    const listener = vi.fn();
    const unsubscribe = h.controller.subscribe(listener);

    h.controller.start();
    h.callbacks().onNeedRefresh?.();

    expect(h.controller.getSnapshot()).toEqual({
      status: 'available',
      offlineReady: false,
      errorMessage: null,
    });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(h.reload).not.toHaveBeenCalled();
    expect(h.saveBeforeReload).not.toHaveBeenCalled();
    expect(h.updateSw).not.toHaveBeenCalled();

    unsubscribe();
  });

  it('saves before activating SW and reloads only after onNeedReload fires', async () => {
    const order: string[] = [];
    let resolveSave!: () => void;
    const h = createHarness(
      () =>
        new Promise<void>((resolve) => {
          order.push('save:start');
          resolveSave = () => {
            order.push('save:end');
            resolve();
          };
        }),
    );
    h.updateSw.mockImplementation(() => {
      order.push('updateSw');
      return Promise.resolve();
    });
    h.reload.mockImplementation(() => {
      order.push('reload');
    });

    h.controller.start();
    h.callbacks().onNeedRefresh?.();

    const acceptPromise = h.controller.acceptUpdate();
    expect(h.controller.getSnapshot().status).toBe('applying');
    expect(h.updateSw).not.toHaveBeenCalled();
    expect(h.reload).not.toHaveBeenCalled();

    // Concurrent duplicate accept should be ignored while applying.
    void h.controller.acceptUpdate();
    expect(h.saveBeforeReload).toHaveBeenCalledTimes(1);

    resolveSave();
    await acceptPromise;

    expect(h.updateSw).toHaveBeenCalledWith(true);
    expect(h.reload).not.toHaveBeenCalled();

    h.callbacks().onNeedReload?.();
    h.callbacks().onNeedReload?.();
    expect(h.reload).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['save:start', 'save:end', 'updateSw', 'reload']);
  });

  it('does not reload on unsolicited onNeedReload and saves first when accepted', async () => {
    const order: string[] = [];
    const h = createHarness(() => {
      order.push('save');
      return Promise.resolve();
    });
    h.reload.mockImplementation(() => {
      order.push('reload');
    });

    h.controller.start();
    h.callbacks().onNeedReload?.();

    expect(h.reload).not.toHaveBeenCalled();
    expect(h.controller.getSnapshot().status).toBe('available');

    await h.controller.acceptUpdate();
    expect(h.updateSw).not.toHaveBeenCalled();
    expect(h.reload).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['save', 'reload']);
  });

  it('keeps prompt open with error and skips update/reload if save fails, allowing retry', async () => {
    let shouldFail = true;
    const h = createHarness(() =>
      shouldFail ? Promise.reject(new Error('disk full')) : Promise.resolve(),
    );

    h.controller.start();
    h.callbacks().onNeedRefresh?.();

    await h.controller.acceptUpdate();
    expect(h.controller.getSnapshot().status).toBe('available');
    expect(h.controller.getSnapshot().errorMessage).toContain('Could not save');
    expect(h.updateSw).not.toHaveBeenCalled();
    expect(h.reload).not.toHaveBeenCalled();

    shouldFail = false;
    await h.controller.acceptUpdate();
    expect(h.updateSw).toHaveBeenCalledTimes(1);
    h.callbacks().onNeedReload?.();
    expect(h.reload).toHaveBeenCalledTimes(1);
  });

  it('dismisses without saving or reloading and re-shows on a later onNeedRefresh', () => {
    const h = createHarness();
    h.controller.start();
    h.callbacks().onNeedRefresh?.();

    h.controller.dismissUpdate();
    expect(h.controller.getSnapshot().status).toBe('dismissed');
    expect(h.saveBeforeReload).not.toHaveBeenCalled();
    expect(h.reload).not.toHaveBeenCalled();

    h.callbacks().onNeedRefresh?.();
    expect(h.controller.getSnapshot().status).toBe('available');
  });

  it('marks offlineReady and ignores registration errors without reloading', () => {
    const h = createHarness();
    h.controller.start();
    h.callbacks().onOfflineReady?.();
    h.callbacks().onRegisterError?.(new Error('offline registration failed'));

    expect(h.controller.getSnapshot()).toEqual({
      status: 'idle',
      offlineReady: true,
      errorMessage: null,
    });
    expect(h.reload).not.toHaveBeenCalled();
  });

  it('provides a defaultSaveBeforeReload stub that resolves', async () => {
    await expect(defaultSaveBeforeReload()).resolves.toBeUndefined();
  });
});
