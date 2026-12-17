// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PhotoCalibration } from '../../../photo-calibration/src/index';
import type { MeasureHostPorts } from '../hostPorts';
import {
  createMeasureStore,
  pickMeasurePoint,
  withCalibration,
  withPhoto,
  withTool,
  type MeasureStore,
} from '../measureStore';
import type { MeasurePhoto } from '../measureTypes';
import { MeasureChrome } from './MeasureChrome';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const cal: PhotoCalibration = {
  kind: 'two-point',
  mmPerPx: 0.5,
  imageToPlane: null,
  confidenceMm: 0.25,
  label: '0.5000 mm/px',
};

function makeBoxPhoto(label = 'bracket.png'): MeasurePhoto {
  const width = 120;
  const height = 100;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const v = x >= 20 && x < 100 && y >= 25 && y < 75 ? 40 : 225;
      const i = (y * width + x) * 4;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  return { width, height, data, label };
}

function makePorts(): { ports: MeasureHostPorts; params: Map<string, number> } {
  const params = new Map<string, number>();
  const listeners = new Set<() => void>();
  const ports: MeasureHostPorts = {
    sets: {
      list: () => [],
      subscribe: () => () => {},
      save: () => Promise.resolve('set-1'),
      load: () => Promise.resolve(null),
      rename: () => {},
      remove: () => {},
    },
    params: {
      list: () => Array.from(params, ([name, valueMm]) => ({ name, valueMm })),
      subscribe: (fn) => {
        listeners.add(fn);
        return () => {
          listeners.delete(fn);
        };
      },
      set: (name, valueMm) => {
        params.set(name, valueMm);
        listeners.forEach((fn) => {
          fn();
        });
      },
      remove: (name) => {
        params.delete(name);
        listeners.forEach((fn) => {
          fn();
        });
      },
    },
    draw: { send: () => Promise.resolve({ ok: true, message: 'Sent' }) },
    scans: { list: () => [], points: () => Promise.resolve(null), scale: () => {} },
  };
  return { ports, params };
}

let root: Root | null = null;
let host: HTMLElement | null = null;

function mount(store: MeasureStore, ports?: MeasureHostPorts): HTMLElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root?.render(<MeasureChrome store={store} ports={ports} onToast={vi.fn()} />);
  });
  return host;
}

function findAll(node: Element, testId: string, out: HTMLElement[] = []): HTMLElement[] {
  for (const child of Array.from(node.children)) {
    if (child.getAttribute('data-testid') === testId && child instanceof HTMLElement) {
      out.push(child);
    }
    findAll(child, testId, out);
  }
  return out;
}

function q(el: Element, id: string): HTMLElement | null {
  return findAll(el, id)[0] ?? null;
}

function click(el: HTMLElement | null): void {
  act(() => {
    el?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
  delete (navigator as { xr?: unknown }).xr;
  delete (navigator as { bluetooth?: unknown }).bluetooth;
  act(() => {
    root?.unmount();
  });
  host?.remove();
  root = null;
  host = null;
});

describe('MeasurePhase3 UI', () => {
  it('detects auto rectangle and auto contour on a calibrated photo', () => {
    const store = createMeasureStore();
    store.update((s) => withCalibration(withPhoto(s, makeBoxPhoto()), cal));
    const el = mount(store);
    click(q(el, 'measure-auto-rect'));
    click(q(el, 'measure-auto-contour'));
    expect(q(el, 'measure-results')?.textContent).toContain('Auto rectangle');
    expect(q(el, 'measure-results')?.textContent).toContain('Auto contour');
  });

  it('shows calibrated-photo fallback when WebXR is unavailable and supports live AR when mocked', async () => {
    const { ports, params } = makePorts();
    const store = createMeasureStore();
    const el = mount(store, ports);
    await flush();
    click(q(el, 'measure-live-ar'));
    await flush();
    expect(q(el, 'measure-ar-fallback')?.textContent).toContain('photo');

    const frameHolder: { cb: ((t: number, f: unknown) => void) | null } = { cb: null };
    (navigator as { xr?: unknown }).xr = {
      isSessionSupported: () => Promise.resolve(true),
      requestSession: () =>
        Promise.resolve({
          requestReferenceSpace: () => Promise.resolve({}),
          requestHitTestSource: () => Promise.resolve({ cancel: vi.fn() }),
          requestAnimationFrame: (cb: (t: number, f: unknown) => void) => {
            frameHolder.cb = cb;
            return 1;
          },
          cancelAnimationFrame: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          end: () => Promise.resolve(),
        }),
    };
    click(q(el, 'measure-live-ar'));
    await flush();
    act(() => {
      frameHolder.cb?.(0, {
        getHitTestResults: () => [
          { getPose: () => ({ transform: { position: { x: 0, y: 0, z: -0.5 } } }) },
        ],
      });
    });
    click(q(el, 'measure-ar-tap'));
    act(() => {
      frameHolder.cb?.(16, {
        getHitTestResults: () => [
          { getPose: () => ({ transform: { position: { x: 0.08, y: 0, z: -0.5 } } }) },
        ],
      });
    });
    click(q(el, 'measure-ar-tap'));
    expect(q(el, 'measure-ar-readings')?.textContent).toContain('80.0 mm');
    click(q(el, 'measure-ar-send-param'));
    expect(params.get('ar_span_1')).toBeCloseTo(80, 2);
    click(q(el, 'measure-ar-stop'));
    await flush();
  });

  it('compares pinned scale reference across photos and sends mean to Params', () => {
    const { ports, params } = makePorts();
    const store = createMeasureStore();
    store.update((s) => withCalibration(withPhoto(s, makeBoxPhoto('a.png')), cal));
    store.update((s) => withTool(s, 'p2p'));
    store.update((s) => pickMeasurePoint(s, { x: 0, y: 0 }));
    store.update((s) => pickMeasurePoint(s, { x: 100, y: 0 }));
    const el = mount(store, ports);

    click(q(el, 'measure-scale-check-toggle'));
    click(q(el, 'measure-scale-check-pin'));
    expect(q(el, 'measure-scale-check-ref')?.textContent).toContain('50.00 mm');

    act(() => {
      store.update((s) => withCalibration(withPhoto(s, makeBoxPhoto('b.png')), cal));
      store.update((s) => withTool(s, 'p2p'));
      store.update((s) => pickMeasurePoint(s, { x: 0, y: 0 }));
      store.update((s) => pickMeasurePoint(s, { x: 112, y: 0 }));
    });
    expect(q(el, 'measure-scale-check-result')?.textContent).toContain('Mismatch');
    click(q(el, 'measure-scale-check-send-param'));
    expect(params.get('checked_span')).toBeCloseTo(53, 2);
  });

  it('computes floor height from 4 picks and sends floor_height to Params', () => {
    const { ports, params } = makePorts();
    const store = createMeasureStore();
    store.update((s) => withPhoto(s, makeBoxPhoto()));
    const el = mount(store, ports);

    click(q(el, 'measure-floor-height-toggle'));
    click(q(el, 'measure-floor-pick'));
    act(() => {
      store.update((s) => pickMeasurePoint(s, { x: 20, y: 80 }));
      store.update((s) => pickMeasurePoint(s, { x: 20, y: 60 }));
      store.update((s) => pickMeasurePoint(s, { x: 70, y: 80 }));
      store.update((s) => pickMeasurePoint(s, { x: 70, y: 40 }));
    });
    expect(q(el, 'measure-floor-result')?.textContent).toContain('200.00 mm');
    click(q(el, 'measure-floor-send-param'));
    expect(params.get('floor_height')).toBeCloseTo(200, 2);
  });

  it('connects a mocked Web Bluetooth laser meter and applies readings as scale and Param', async () => {
    const { ports, params } = makePorts();
    const listenerHolder: { fn: ((ev: unknown) => void) | null } = { fn: null };
    (navigator as { bluetooth?: unknown }).bluetooth = {
      requestDevice: () =>
        Promise.resolve({
          name: 'MockLaser',
          gatt: {
            connected: true,
            connect: function () {
              return Promise.resolve(this);
            },
            disconnect: vi.fn(),
            getPrimaryServices: () =>
              Promise.resolve([
                {
                  getCharacteristics: () =>
                    Promise.resolve([
                      {
                        properties: { notify: true },
                        startNotifications: () => Promise.resolve(),
                        stopNotifications: () => Promise.resolve(),
                        addEventListener: (_t: string, fn: (ev: unknown) => void) => {
                          listenerHolder.fn = fn;
                        },
                        removeEventListener: vi.fn(),
                      },
                    ]),
                },
              ]),
          },
        }),
    };
    const store = createMeasureStore();
    const el = mount(store, ports);

    click(q(el, 'measure-laser-toggle'));
    click(q(el, 'measure-laser-connect'));
    await flush();

    act(() => {
      const bytes = new TextEncoder().encode('42.5 mm');
      listenerHolder.fn?.({ target: { value: new DataView(bytes.buffer) } });
    });
    expect(q(el, 'measure-laser-reading')?.textContent).toContain('42.50 mm');
    click(q(el, 'measure-laser-use-scale'));
    expect(store.getState().knownMm).toBeCloseTo(42.5, 2);
    click(q(el, 'measure-laser-send-param'));
    expect(params.get('laser_1')).toBeCloseTo(42.5, 2);
  });
});
