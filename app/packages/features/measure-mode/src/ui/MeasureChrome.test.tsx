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
import { MeasureChrome } from './MeasureChrome';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const cal: PhotoCalibration = {
  kind: 'two-point',
  mmPerPx: 0.25,
  imageToPlane: null,
  confidenceMm: 0.35,
  label: '0.2500 mm/px',
};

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

function findAll(root: Element, testId: string, out: HTMLElement[] = []): HTMLElement[] {
  for (const child of Array.from(root.children)) {
    if (child.getAttribute('data-testid') === testId && child instanceof HTMLElement)
      out.push(child);
    findAll(child, testId, out);
  }
  return out;
}

function q(el: HTMLElement, id: string): HTMLElement | null {
  return findAll(el, id)[0] ?? null;
}
function click(el: HTMLElement | null): void {
  act(() => {
    el?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

function loadedStore(): MeasureStore {
  const store = createMeasureStore();
  store.update((s) =>
    withCalibration(
      withPhoto(s, {
        width: 8,
        height: 8,
        data: new Uint8ClampedArray(8 * 8 * 4),
        label: 'bracket.jpg',
      }),
      cal,
    ),
  );
  return store;
}

beforeEach(() => {
  // jsdom has no 2D canvas; the stage skips drawing when there is no context.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
  act(() => {
    root?.unmount();
  });
  host?.remove();
  root = null;
  host = null;
});

describe('MeasureChrome', () => {
  it('shows the empty stage and locks the tools until a photo is calibrated', () => {
    const el = mount(createMeasureStore());
    expect(q(el, 'measure-empty')).not.toBeNull();
    expect(q(el, 'measure-scale')?.textContent).toBe('Scale: not set');
    expect(q(el, 'measure-panel')?.textContent).toContain('Open a photo first.');
    expect(q(el, 'measure-results')?.textContent).toContain('Measurements appear here.');
  });

  it('reads the scale and confidence in mm after calibration', () => {
    const el = mount(loadedStore());
    expect(q(el, 'measure-scale')?.textContent).toBe('Scale: 0.2500 mm/px \u00b10.35 mm');
    const tool = q(el, 'measure-tool-p2p') as HTMLButtonElement;
    expect(tool.disabled).toBe(false);
  });

  it('lists a finished distance and re-formats it when the unit changes', () => {
    const store = loadedStore();
    store.update((s) => withTool(s, 'p2p'));
    store.update((s) => pickMeasurePoint(s, { x: 0, y: 0 }));
    store.update((s) => pickMeasurePoint(s, { x: 160, y: 120 }));
    const el = mount(store);
    const first = q(el, 'measure-metric-value');
    expect(first?.textContent).toBe('50.00 mm');
    click(q(el, 'measure-unit-in'));
    expect(q(el, 'measure-metric-value')?.textContent).toBe('1.969 in');
    click(q(el, 'measure-unit-frac'));
    expect(q(el, 'measure-metric-value')?.textContent).toBe('1 31/32 in');
  });

  it('deletes a result and clears the list', () => {
    const store = loadedStore();
    store.update((s) => withTool(s, 'p2p'));
    for (const x of [0, 40, 80, 120]) store.update((s) => pickMeasurePoint(s, { x, y: 0 }));
    const el = mount(store);
    expect(findAll(el, 'measure-result-row')).toHaveLength(2);
    click(q(el, 'measure-result-delete'));
    expect(findAll(el, 'measure-result-row')).toHaveLength(1);
    click(q(el, 'measure-clear'));
    expect(findAll(el, 'measure-result-row')).toHaveLength(0);
  });

  it('opens the file picker for the openPhoto command', () => {
    const store = createMeasureStore();
    const el = mount(store);
    const input = q(el, 'measure-file-input') as HTMLInputElement;
    const clickSpy = vi.spyOn(input, 'click');
    act(() => {
      store.command('openPhoto');
    });
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it('calibrates from two picks and a known length', () => {
    const store = createMeasureStore();
    store.update((s) =>
      withPhoto(s, { width: 8, height: 8, data: new Uint8ClampedArray(8 * 8 * 4), label: 'a.png' }),
    );
    store.update((s) => pickMeasurePoint(s, { x: 0, y: 0 }));
    store.update((s) => pickMeasurePoint(s, { x: 400, y: 0 }));
    const el = mount(store);
    click(q(el, 'measure-set-scale'));
    expect(store.getState().calibration?.mmPerPx).toBeCloseTo(0.25, 9);
    expect(store.getState().step).toBe('measure');
  });

  it('wires Phase 2 bridges: Send to Params, Send to Draw, and Save/Load set', async () => {
    const store = loadedStore();
    store.update((s) => withTool(s, 'p2p'));
    store.update((s) => pickMeasurePoint(s, { x: 0, y: 0 }));
    store.update((s) => pickMeasurePoint(s, { x: 160, y: 120 }));

    const setParam = vi.fn();
    const sendDraw = vi.fn(() => Promise.resolve({ ok: true, message: 'Sent to Draw' }));
    const saveSet = vi.fn(() => Promise.resolve('set-1'));
    const ports: MeasureHostPorts = {
      sets: {
        list: () => [],
        subscribe: () => () => undefined,
        save: saveSet,
        load: vi.fn(() => Promise.resolve(null)),
        rename: vi.fn(),
        remove: vi.fn(),
      },
      params: {
        list: () => [{ name: 'bracket_width', valueMm: 50 }],
        subscribe: () => () => undefined,
        set: setParam,
        remove: vi.fn(),
      },
      draw: { send: sendDraw },
      scans: { list: () => [], points: vi.fn(() => Promise.resolve(null)), scale: vi.fn() },
    };

    const el = mount(store, ports);
    click(q(el, 'measure-send-param'));
    expect(setParam).toHaveBeenCalledWith('p2p_1', 50);

    click(q(el, 'measure-send-draw'));
    expect(sendDraw).toHaveBeenCalledTimes(1);

    await act(async () => {
      click(q(el, 'measure-save-set'));
      await Promise.resolve();
    });
    expect(saveSet).toHaveBeenCalledTimes(1);
    expect(q(el, 'measure-params-list')?.textContent).toContain('bracket_width = 50.00 mm');
  });
});
