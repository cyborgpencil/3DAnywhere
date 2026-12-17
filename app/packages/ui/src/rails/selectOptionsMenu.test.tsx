// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SelectOptionsHostProvider } from '../model/selectOptionsHost';
import { SelectionBar } from '../model/SelectionBar';
import { RightRail, type RightRailProps } from './RightRail';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const noop = (): void => undefined;

const railProps: RightRailProps = {
  uiMode: 'part',
  activeToolId: null,
  snapEnabled: true,
  snapMenuOpen: false,
  showMenuOpen: false,
  canUndo: false,
  canRedo: false,
  onSelectIdle: noop,
  onSelectTool: noop,
  onToggleSnapMenu: noop,
  onToggleShowMenu: noop,
  onUndo: noop,
  onRedo: noop,
  onChangeSelectToolKind: noop,
  onChangeSelectModifierOp: noop,
};

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function findIn(el: Element, testId: string): HTMLElement | null {
  for (const child of Array.from(el.children)) {
    if (child.getAttribute('data-testid') === testId) return child as HTMLElement;
    const nested = findIn(child, testId);
    if (nested) return nested;
  }
  return null;
}

function byId(testId: string): HTMLElement | null {
  return findIn(document.body, testId);
}

function pointer(el: Element, type: 'pointerdown' | 'pointerup'): void {
  act(() => {
    el.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: 5, clientY: 5 }));
  });
}

function mount(onMode = vi.fn(), onSelectIdle = vi.fn()): void {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root?.render(
      <SelectOptionsHostProvider>
        <RightRail {...railProps} onSelectIdle={onSelectIdle} />
        <SelectionBar mode="body" xray={false} onMode={onMode} onToggleXray={noop} />
      </SelectOptionsHostProvider>,
    );
  });
}

function holdSelect(): void {
  const select = byId('rail-select');
  if (!select) throw new Error('rail-select missing');
  pointer(select, 'pointerdown');
  act(() => {
    vi.advanceTimersByTime(500);
  });
  pointer(select, 'pointerup');
  act(() => {
    select.click();
  });
}

describe('Select options live in the Select click+hold menu', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    host?.remove();
    root = null;
    host = null;
    vi.useRealTimers();
  });

  it('keeps the options hidden on a normal tap or click of Select', () => {
    const onSelectIdle = vi.fn();
    mount(vi.fn(), onSelectIdle);
    expect(byId('selection-bar')).toBeNull();
    const select = byId('rail-select');
    if (!select) throw new Error('rail-select missing');
    pointer(select, 'pointerdown');
    act(() => {
      vi.advanceTimersByTime(100);
    });
    pointer(select, 'pointerup');
    act(() => {
      select.click();
    });
    expect(onSelectIdle).toHaveBeenCalledTimes(1);
    expect(byId('selection-bar')).toBeNull();
    expect(byId('select-tool-popup')).toBeNull();
  });

  it('opens the options with click+hold and lists every option in the menu', () => {
    mount();
    holdSelect();
    const popup = byId('select-tool-popup');
    expect(popup).not.toBeNull();
    const bar = byId('selection-bar');
    expect(bar).not.toBeNull();
    expect(popup?.contains(bar ?? null)).toBe(true);
    for (const id of ['auto', 'body', 'vertex', 'edge', 'face']) {
      expect(byId(`select-mode-${id}`), id).not.toBeNull();
    }
    expect(byId('select-xray')).not.toBeNull();
  });

  it('closes the menu right away when a mode is picked', () => {
    const onMode = vi.fn();
    mount(onMode);
    holdSelect();
    act(() => {
      byId('select-mode-face')?.click();
    });
    expect(onMode).toHaveBeenCalledWith('face');
    expect(byId('select-tool-popup')).toBeNull();
    expect(byId('selection-bar')).toBeNull();
  });

  it('closes on Escape and on a tap outside the menu', () => {
    mount();
    holdSelect();
    expect(byId('selection-bar')).not.toBeNull();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(byId('selection-bar')).toBeNull();
    holdSelect();
    expect(byId('selection-bar')).not.toBeNull();
    pointer(document.body, 'pointerdown');
    expect(byId('selection-bar')).toBeNull();
    expect(byId('select-tool-popup')).toBeNull();
  });

  it('keeps the menu open while X-ray is toggled', () => {
    mount();
    holdSelect();
    act(() => {
      byId('select-xray')?.click();
    });
    expect(byId('select-tool-popup')).not.toBeNull();
  });
});
