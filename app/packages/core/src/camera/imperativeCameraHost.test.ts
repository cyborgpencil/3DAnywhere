import { describe, expect, it, vi } from 'vitest';
import { createDefaultCamera } from '../document/factory';
import { createDocumentStore } from '../store/documentStore';
import { createImperativeCameraHost } from './imperativeCameraHost';

describe('createImperativeCameraHost', () => {
  it('dispatches world listeners before overlay listeners in one per-frame pass', () => {
    const callbacks: (() => void)[] = [];
    const store = createDocumentStore(undefined, {
      batchCameraNotify: true,
      requestCameraFrame: (cb) => {
        callbacks.push(cb);
        return callbacks.length;
      },
      cancelCameraFrame: vi.fn(),
    });
    const host = createImperativeCameraHost(store);
    const order: string[] = [];

    const unsubOverlay = host.subscribeFrame((cam) => {
      order.push(`overlay:${cam.zoom.toFixed(1)}`);
    }, 'overlay');
    const unsubWorld = host.subscribeFrame((cam) => {
      order.push(`world:${cam.zoom.toFixed(1)}`);
    }, 'world');

    const base = createDefaultCamera();
    store.setCamera({ ...base, zoom: 1.5 }, { batch: true });
    store.setCamera({ ...base, zoom: 2.0 }, { batch: true });
    store.setCamera({ ...base, zoom: 2.5 }, { batch: true });

    expect(order).toEqual([]);
    expect(host.getCamera().zoom).toBe(2.5);
    expect(callbacks.length).toBe(1);

    callbacks[0]?.();
    expect(order).toEqual(['world:2.5', 'overlay:2.5']);
    expect(host.getStats()).toEqual({
      framePasses: 1,
      worldNotifies: 1,
      overlayNotifies: 1,
      maxPassesPerTurn: 1,
      worldSubscribers: 1,
      overlaySubscribers: 1,
    });

    unsubWorld();
    unsubOverlay();
    expect(host.getStats().worldSubscribers).toBe(0);
    expect(host.getStats().overlaySubscribers).toBe(0);
    host.dispose();
  });

  it('flushes batched camera notifications and unsubscribes on dispose', () => {
    const callbacks: (() => void)[] = [];
    const store = createDocumentStore(undefined, {
      batchCameraNotify: true,
      requestCameraFrame: (cb) => {
        callbacks.push(cb);
        return callbacks.length;
      },
      cancelCameraFrame: vi.fn(),
    });
    const host = createImperativeCameraHost(store);
    const seen: number[] = [];
    host.subscribeFrame((cam) => {
      seen.push(cam.zoom);
    }, 'overlay');

    store.setCamera({ ...createDefaultCamera(), zoom: 3.25 }, { batch: true });
    host.flush();
    expect(seen).toEqual([3.25]);

    host.dispose();
    store.setCamera({ ...createDefaultCamera(), zoom: 4.0 });
    expect(seen).toEqual([3.25]);
  });
});
