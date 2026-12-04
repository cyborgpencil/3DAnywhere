// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SelectionBar, type SelectionBarProps } from './SelectionBar';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function byTestId(root: Element, testId: string): HTMLElement | null {
  for (const child of Array.from(root.children)) {
    if (child.getAttribute('data-testid') === testId) return child as HTMLElement;
    const nested = byTestId(child, testId);
    if (nested) return nested;
  }
  return null;
}

describe('SelectionBar', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    container?.remove();
    root = null;
    container = null;
  });

  function render(overrides: Partial<SelectionBarProps> = {}): HTMLDivElement {
    const props: SelectionBarProps = {
      mode: 'body',
      xray: false,
      onMode: vi.fn(),
      onToggleXray: vi.fn(),
      ...overrides,
    };
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(<SelectionBar {...props} />);
    });
    return container;
  }

  it('shows Body, Vertex 1, Edge 2, Face 3 and X-ray, with the active mode checked', () => {
    const el = render({ mode: 'edge' });
    expect(byTestId(el, 'select-mode-body')?.textContent).toBe('Body');
    expect(byTestId(el, 'select-mode-vertex')?.textContent).toBe('Vertex1');
    expect(byTestId(el, 'select-mode-edge')?.textContent).toBe('Edge2');
    expect(byTestId(el, 'select-mode-face')?.textContent).toBe('Face3');
    expect(byTestId(el, 'select-mode-edge')?.getAttribute('aria-checked')).toBe('true');
    expect(byTestId(el, 'select-mode-body')?.getAttribute('aria-checked')).toBe('false');
    expect(byTestId(el, 'select-xray')?.getAttribute('aria-pressed')).toBe('false');
  });

  it('reports mode clicks and the X-ray toggle', () => {
    const onMode = vi.fn();
    const onToggleXray = vi.fn();
    const el = render({ onMode, onToggleXray, xray: true });
    act(() => {
      byTestId(el, 'select-mode-face')?.click();
    });
    act(() => {
      byTestId(el, 'select-xray')?.click();
    });
    expect(onMode).toHaveBeenCalledWith('face');
    expect(onToggleXray).toHaveBeenCalledTimes(1);
    expect(byTestId(el, 'select-xray')?.className).toBe('is-sel');
  });

  it('adds a Multi toggle only when the app wires one', () => {
    expect(byTestId(render(), 'select-multi')).toBeNull();
    afterEachCleanup();
    const onToggleMulti = vi.fn();
    const el = render({ multi: true, onToggleMulti });
    expect(byTestId(el, 'select-multi')?.getAttribute('aria-pressed')).toBe('true');
  });

  function afterEachCleanup(): void {
    act(() => {
      root?.unmount();
    });
    container?.remove();
  }
});
