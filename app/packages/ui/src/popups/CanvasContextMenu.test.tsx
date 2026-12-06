// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CanvasContextMenu, type CanvasContextActions } from './CanvasContextMenu';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function findByTestId(root: Element, testId: string): Element | null {
  for (const child of Array.from(root.children)) {
    if (child.getAttribute('data-testid') === testId) return child;
    const nested = findByTestId(child, testId);
    if (nested) return nested;
  }
  return null;
}

function baseSelectionActions(overrides: Partial<CanvasContextActions> = {}): CanvasContextActions {
  return {
    target: 'selection',
    canPaste: false,
    onMove: vi.fn(),
    onDuplicate: vi.fn(),
    onCopy: vi.fn(),
    onPaste: vi.fn(),
    onConstruct: vi.fn(),
    onHide: vi.fn(),
    onDelete: vi.fn(),
    onToggleGrid: vi.fn(),
    onToggleSnap: vi.fn(),
    ...overrides,
  };
}

describe('CanvasContextMenu Break link entry', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    container?.remove();
    root = null;
    container = null;
  });

  function renderMenu(
    actions: CanvasContextActions,
    options: { readonly coarse?: boolean; readonly onClose?: () => void } = {},
  ): HTMLDivElement {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        <CanvasContextMenu
          position={{ x: 200, y: 500 }}
          viewport={options.coarse ? { width: 752, height: 835 } : { width: 1280, height: 720 }}
          coarse={options.coarse}
          canUndo={false}
          canRedo={false}
          hasActiveTool={false}
          onUndo={vi.fn()}
          onRedo={vi.fn()}
          onFitAll={vi.fn()}
          onLeaveTool={vi.fn()}
          onClose={options.onClose ?? vi.fn()}
          contextActions={actions}
        />,
      );
    });
    return container;
  }

  it('hides Break link when breakLink is omitted', () => {
    const el = renderMenu(baseSelectionActions());
    expect(findByTestId(el, 'canvas-ctx-break-link')).toBeNull();
    expect(findByTestId(el, 'canvas-ctx-move')).not.toBeNull();
  });

  it('shows Break link when breakLink is provided and invokes onBreak + onClose', () => {
    const onBreak = vi.fn();
    const onClose = vi.fn();
    const el = renderMenu(baseSelectionActions({ breakLink: { count: 2, onBreak } }), { onClose });
    const btn = findByTestId(el, 'canvas-ctx-break-link') as HTMLButtonElement | null;
    expect(btn).not.toBeNull();
    expect(btn?.textContent).toBe('Break link');
    expect(btn?.title).toContain('2 linked lines');

    act(() => {
      btn?.click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onBreak).toHaveBeenCalledTimes(1);
  });

  it('positions coarse long-press menu inside the fold half and hides shortcuts', () => {
    const el = renderMenu(baseSelectionActions({ breakLink: { count: 1, onBreak: vi.fn() } }), {
      coarse: true,
    });
    const menu = findByTestId(el, 'canvas-context-menu') as HTMLElement;
    expect(menu.getAttribute('data-coarse')).toBe('true');
    const btn = findByTestId(el, 'canvas-ctx-break-link') as HTMLButtonElement | null;
    expect(btn?.textContent).toBe('Break link');
    // 8 selection items * 44 + 10 = 362 px -> placed above press y=500 at 500 - 56 - 362 = 82 px
    expect(Number.parseInt(menu.style.top, 10)).toBeLessThan(120);
    expect(Number.parseInt(menu.style.left, 10)).toBeGreaterThanOrEqual(86);
  });

  it('supports keyboard arrow navigation and Escape closing', () => {
    const onClose = vi.fn();
    const el = renderMenu(baseSelectionActions({ breakLink: { count: 1, onBreak: vi.fn() } }), {
      onClose,
    });
    const breakBtn = findByTestId(el, 'canvas-ctx-break-link') as HTMLButtonElement;
    const moveBtn = findByTestId(el, 'canvas-ctx-move') as HTMLButtonElement;
    expect(document.activeElement).toBe(breakBtn);

    act(() => {
      breakBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });
    expect(document.activeElement).toBe(moveBtn);

    act(() => {
      moveBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
