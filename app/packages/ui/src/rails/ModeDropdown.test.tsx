// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModeDropdown } from './ModeDropdown';
import {
  MESH_COMING_SOON,
  MODE_OPTIONS,
  modeForShortcut,
  nextEnabledIndex,
} from './modeDropdownModel';

function findByTestId(root: Element, testId: string): HTMLElement | null {
  for (const child of Array.from(root.children)) {
    if (child.getAttribute('data-testid') === testId) return child as HTMLElement;
    const nested = findByTestId(child, testId);
    if (nested) return nested;
  }
  return null;
}

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const keys = (
  code: string,
  mods: Partial<Record<'alt' | 'ctrl' | 'meta' | 'shift', boolean>> = {},
) => ({
  code,
  altKey: mods.alt ?? false,
  ctrlKey: mods.ctrl ?? false,
  metaKey: mods.meta ?? false,
  shiftKey: mods.shift ?? false,
});

describe('mode drop-down helpers', () => {
  it('lists Sketch, Part and Mesh with Mesh disabled as coming soon', () => {
    expect(MODE_OPTIONS.map((o) => o.label)).toEqual(['Sketch', 'Part', 'Mesh']);
    expect(MODE_OPTIONS[2]?.disabledReason).toBe(MESH_COMING_SOON);
  });

  it('maps Alt+1 and Alt+2 to modes and ignores Alt+3 while Mesh is not built', () => {
    expect(modeForShortcut(keys('Digit1', { alt: true }))).toBe('sketch');
    expect(modeForShortcut(keys('Digit2', { alt: true }))).toBe('part');
    expect(modeForShortcut(keys('Digit3', { alt: true }))).toBeNull();
    expect(modeForShortcut(keys('Digit1'))).toBeNull();
    expect(modeForShortcut(keys('Digit1', { alt: true, ctrl: true }))).toBeNull();
  });

  it('skips the disabled Mesh item and wraps when moving the highlight', () => {
    expect(nextEnabledIndex(MODE_OPTIONS, 0, 1)).toBe(1);
    expect(nextEnabledIndex(MODE_OPTIONS, 1, 1)).toBe(0);
    expect(nextEnabledIndex(MODE_OPTIONS, 0, -1)).toBe(1);
  });
});

describe('ModeDropdown', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    if (root) act(() => root?.unmount());
    container?.remove();
    container = null;
    root = null;
  });

  function mount(uiMode: 'sketch' | 'part') {
    const onSketch = vi.fn();
    const onPart = vi.fn();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        <ModeDropdown uiMode={uiMode} onSelectModeSketch={onSketch} onSelectModePart={onPart} />,
      );
    });
    const q = (id: string): HTMLElement | null => (container ? findByTestId(container, id) : null);
    return { onSketch, onPart, q };
  }

  it('shows the current mode and opens a menu with a checked item', () => {
    const { q } = mount('part');
    const trigger = q('mode-dropdown');
    expect(trigger?.textContent).toContain('Part');
    expect(trigger?.getAttribute('aria-expanded')).toBe('false');
    act(() => trigger?.click());
    expect(trigger?.getAttribute('aria-expanded')).toBe('true');
    expect(q('mode-part')?.getAttribute('aria-checked')).toBe('true');
    expect(q('mode-mesh')?.getAttribute('aria-disabled')).toBe('true');
    expect(q('mode-mesh')?.textContent).toContain('Coming soon');
  });

  it('switches mode from the menu and closes it; disabled Mesh does nothing', () => {
    const { q, onSketch, onPart } = mount('part');
    act(() => q('mode-dropdown')?.click());
    act(() => q('mode-mesh')?.click());
    expect(q('mode-menu')).not.toBeNull();
    act(() => q('mode-sketch')?.click());
    expect(onSketch).toHaveBeenCalledTimes(1);
    expect(onPart).not.toHaveBeenCalled();
    expect(q('mode-menu')).toBeNull();
  });

  it('switches with Alt+1 / Alt+2 from anywhere except text fields', () => {
    const { onSketch, onPart } = mount('sketch');
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit2', altKey: true }));
    });
    expect(onPart).toHaveBeenCalledTimes(1);
    const input = document.createElement('input');
    document.body.appendChild(input);
    act(() => {
      input.dispatchEvent(
        new KeyboardEvent('keydown', { code: 'Digit2', altKey: true, bubbles: true }),
      );
    });
    expect(onPart).toHaveBeenCalledTimes(1);
    input.remove();
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1', altKey: true }));
    });
    expect(onSketch).not.toHaveBeenCalled();
  });

  it('closes on Escape and returns focus to the button', () => {
    const { q } = mount('sketch');
    act(() => q('mode-dropdown')?.click());
    const menu = q('mode-menu');
    act(() => {
      menu?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(q('mode-menu')).toBeNull();
    expect(document.activeElement).toBe(q('mode-dropdown'));
  });
});
