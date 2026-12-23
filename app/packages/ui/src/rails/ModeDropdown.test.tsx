// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModeDropdown } from './ModeDropdown';
import {
  MODE_OPTIONS,
  modeForShortcut,
  nextEnabledIndex,
  type ModeId,
  type ModeOption,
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

const SYNTHETIC_WITH_DISABLED: readonly ModeOption[] = [
  ...MODE_OPTIONS,
  {
    id: 'mesh',
    label: 'Mesh',
    shortcut: 'Alt+3',
    digit: 'Digit3',
    disabledReason: 'Disabled in test',
  },
];

const ALL_OPTIONS = [
  ...MODE_OPTIONS,
  { id: 'cam' as const, label: 'CAM', shortcut: 'Alt+6', digit: 'Digit6' },
];

describe('mode drop-down helpers', () => {
  it('lists only built modes by default with zero Coming soon entries', () => {
    expect(MODE_OPTIONS.map((o) => o.label)).toEqual(['Sketch', 'Part']);
    expect(MODE_OPTIONS.every((o) => !o.disabledReason)).toBe(true);
  });

  it('maps Alt+1, Alt+2, and Alt+6 to modes and ignores unbound Alt+3 or dropdown-only modes', () => {
    const withDropdownOnly: readonly ModeOption[] = [
      ...ALL_OPTIONS,
      { id: 'electronics', label: 'Electronics', shortLabel: 'Elec', shortcut: '', digit: '' },
    ];
    expect(modeForShortcut(keys('Digit1', { alt: true }), ALL_OPTIONS)).toBe('sketch');
    expect(modeForShortcut(keys('Digit2', { alt: true }), ALL_OPTIONS)).toBe('part');
    expect(modeForShortcut(keys('Digit6', { alt: true }), ALL_OPTIONS)).toBe('cam');
    expect(modeForShortcut(keys('Digit3', { alt: true }), ALL_OPTIONS)).toBeNull();
    expect(modeForShortcut(keys('', { alt: true }), withDropdownOnly)).toBeNull();
    expect(modeForShortcut(keys('Digit1'))).toBeNull();
    expect(modeForShortcut(keys('Digit1', { alt: true, ctrl: true }))).toBeNull();
  });

  it('skips disabled options when provided and wraps across enabled items', () => {
    expect(nextEnabledIndex(SYNTHETIC_WITH_DISABLED, 0, 1)).toBe(1);
    expect(nextEnabledIndex(SYNTHETIC_WITH_DISABLED, 1, 1)).toBe(0);
    expect(nextEnabledIndex(SYNTHETIC_WITH_DISABLED, 0, -1)).toBe(1);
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

  function mount(uiMode: ModeId, modes?: readonly ModeOption[]) {
    const onSketch = vi.fn();
    const onPart = vi.fn();
    const onSelectMode = vi.fn();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        <ModeDropdown
          uiMode={uiMode}
          modes={modes}
          onSelectMode={modes ? onSelectMode : undefined}
          onSelectModeSketch={onSketch}
          onSelectModePart={onPart}
        />,
      );
    });
    const q = (id: string): HTMLElement | null => (container ? findByTestId(container, id) : null);
    return { onSketch, onPart, onSelectMode, q };
  }

  it('shows the current mode and opens a menu with only built modes', () => {
    const { q } = mount('part');
    const trigger = q('mode-dropdown');
    expect(trigger?.textContent).toContain('Part');
    expect(trigger?.getAttribute('aria-expanded')).toBe('false');
    act(() => trigger?.click());
    expect(trigger?.getAttribute('aria-expanded')).toBe('true');
    expect(q('mode-part')?.getAttribute('aria-checked')).toBe('true');
    expect(q('mode-sketch')?.getAttribute('aria-checked')).toBe('false');
    expect(q('mode-mesh')).toBeNull();
    expect(q('mode-menu')?.textContent).not.toContain('Coming soon');
  });

  it('switches mode from the menu and closes it; supports dynamic custom mode options', () => {
    const { q, onSketch, onPart } = mount('part');
    act(() => q('mode-dropdown')?.click());
    act(() => q('mode-sketch')?.click());
    expect(onSketch).toHaveBeenCalledTimes(1);
    expect(onPart).not.toHaveBeenCalled();
    expect(q('mode-menu')).toBeNull();

    const custom: readonly ModeOption[] = [
      ...MODE_OPTIONS,
      { id: 'mesh', label: 'Mesh', shortcut: 'Alt+3', digit: 'Digit3' },
    ];
    const dyn = mount('part', custom);
    act(() => dyn.q('mode-dropdown')?.click());
    act(() => dyn.q('mode-mesh')?.click());
    expect(dyn.onSelectMode).toHaveBeenCalledWith('mesh');
    expect(dyn.q('mode-menu')).toBeNull();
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

  it('displays shortLabel on compact trigger while keeping full label and shortcut in menu', () => {
    const modes: readonly ModeOption[] = [
      ...MODE_OPTIONS,
      {
        id: 'materials',
        label: 'Materials',
        shortLabel: 'Mat.',
        shortcut: 'Alt+8',
        digit: 'Digit8',
      },
    ];
    const fromPart = mount('part', modes);
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit8', altKey: true }));
    });
    expect(fromPart.onSelectMode).toHaveBeenCalledWith('materials');

    const mat = mount('materials', modes);
    expect(mat.q('mode-dropdown')?.textContent).toContain('Mat.');
    act(() => mat.q('mode-dropdown')?.click());
    expect(mat.q('mode-materials')?.textContent).toContain('Materials');
    expect(mat.q('mode-materials')?.textContent).toContain('Alt+8');
  });
});
