// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModelSelectLayer, type ModelSelectLayerProps } from './ModelSelectLayer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function fire(el: Element, type: string, x: number, y: number, pointerType = 'touch'): void {
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y });
  Object.defineProperty(event, 'pointerId', { value: 1 });
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  act(() => {
    el.dispatchEvent(event);
  });
}

describe('ModelSelectLayer hover', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    host?.remove();
    root = null;
    host = null;
  });

  function mount(over: Partial<ModelSelectLayerProps>): Element {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    const props: ModelSelectLayerProps = {
      enabled: true,
      multi: false,
      onTap: vi.fn(),
      onBox: vi.fn(),
      ...over,
    };
    act(() => {
      root?.render(<ModelSelectLayer {...props} />);
    });
    const layer = host.firstElementChild;
    if (!layer) throw new Error('no layer');
    (layer as HTMLElement).setPointerCapture = vi.fn();
    return layer;
  }

  it('reports mouse hover while no button is down', () => {
    const onHover = vi.fn();
    const layer = mount({ onHover });
    fire(layer, 'pointermove', 30, 40);
    expect(onHover).toHaveBeenCalledWith({ x: 30, y: 40 }, 'pointer');
  });

  it('lights the element under a held finger, then clears when it lifts', () => {
    const onHover = vi.fn();
    const onHoverEnd = vi.fn();
    const onTap = vi.fn();
    const layer = mount({ onHover, onHoverEnd, onTap, isTouch: () => true });
    fire(layer, 'pointerdown', 50, 60);
    expect(onHover).toHaveBeenLastCalledWith({ x: 50, y: 60 }, 'touch');
    fire(layer, 'pointermove', 53, 62);
    expect(onHover).toHaveBeenLastCalledWith({ x: 53, y: 62 }, 'touch');
    fire(layer, 'pointerup', 53, 62);
    expect(onTap).toHaveBeenCalledOnce();
    expect(onHoverEnd).toHaveBeenCalledOnce();
  });

  it('ends the touch hover when the hold turns into a box drag', () => {
    const onHover = vi.fn();
    const onHoverEnd = vi.fn();
    const layer = mount({ onHover, onHoverEnd, isTouch: () => true });
    fire(layer, 'pointerdown', 10, 10);
    fire(layer, 'pointermove', 60, 60);
    expect(onHoverEnd).toHaveBeenCalledOnce();
  });

  it('does not hover under a pressed mouse button', () => {
    const onHover = vi.fn();
    const layer = mount({ onHover, isTouch: () => false });
    fire(layer, 'pointerdown', 10, 10, 'mouse');
    fire(layer, 'pointermove', 12, 12, 'mouse');
    expect(onHover).not.toHaveBeenCalled();
  });

  it('triggers onLongPress after 450 ms hold for touch and mouse and suppresses release tap', () => {
    vi.useFakeTimers();
    try {
      const onLongPress = vi.fn();
      const onTap = vi.fn();
      const onBox = vi.fn();
      const touchLayer = mount({ onLongPress, onTap, onBox, isTouch: () => true });
      fire(touchLayer, 'pointerdown', 100, 120);
      act(() => {
        vi.advanceTimersByTime(460);
      });
      expect(onLongPress).toHaveBeenCalledWith({ x: 100, y: 120 }, true);
      fire(touchLayer, 'pointerup', 100, 120);
      expect(onTap).not.toHaveBeenCalled();
      expect(onBox).not.toHaveBeenCalled();

      act(() => {
        root?.unmount();
      });
      host?.remove();

      onLongPress.mockClear();
      const mouseLayer = mount({ onLongPress, onTap, onBox, isTouch: () => false });
      fire(mouseLayer, 'pointerdown', 140, 160);
      act(() => {
        vi.advanceTimersByTime(460);
      });
      expect(onLongPress).toHaveBeenCalledWith({ x: 140, y: 160 }, false);
      fire(mouseLayer, 'pointerup', 140, 160);
      expect(onTap).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('cancels onLongPress when pointer drags beyond hold tolerance', () => {
    vi.useFakeTimers();
    try {
      const onLongPress = vi.fn();
      const layer = mount({ onLongPress });
      fire(layer, 'pointerdown', 20, 20, 'mouse');
      fire(layer, 'pointermove', 45, 45, 'mouse');
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(onLongPress).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('calls onTap when pointerdown and pointerup arrive synchronously before re-render', () => {
    const onTap = vi.fn();
    const layer = mount({ onTap, isTouch: () => true });
    const makeEvent = (type: string): MouseEvent => {
      const ev = new MouseEvent(type, { bubbles: true, button: 0, clientX: 80, clientY: 90 });
      Object.defineProperty(ev, 'pointerId', { value: 9 });
      return ev;
    };
    act(() => {
      layer.dispatchEvent(makeEvent('pointerdown'));
      layer.dispatchEvent(makeEvent('pointerup'));
    });
    expect(onTap).toHaveBeenCalledOnce();
    expect(onTap).toHaveBeenCalledWith({ x: 80, y: 90 }, 'replace');
  });
});
