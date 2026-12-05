// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModelSelectLayer, type ModelSelectLayerProps } from './ModelSelectLayer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function fire(el: Element, type: string, x: number, y: number): void {
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y });
  Object.defineProperty(event, 'pointerId', { value: 1 });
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
    fire(layer, 'pointerdown', 10, 10);
    fire(layer, 'pointermove', 12, 12);
    expect(onHover).not.toHaveBeenCalled();
  });
});
