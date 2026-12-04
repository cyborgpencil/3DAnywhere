// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BooleanPanel, type BooleanBodyOption, type BooleanDraft } from './index';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const BODIES: readonly BooleanBodyOption[] = [
  { featureId: 'ex-1', name: 'Body 1', volumeMm3: 4000 },
  { featureId: 'ex-2', name: 'Body 2', volumeMm3: 4000 },
];

function walkByTestId(root: HTMLElement, testId: string): HTMLElement | null {
  if (root.getAttribute('data-testid') === testId) return root;
  for (const child of Array.from(root.children)) {
    if (child instanceof HTMLElement) {
      const hit = walkByTestId(child, testId);
      if (hit) return hit;
    }
  }
  return null;
}

function getByTestId(root: HTMLElement, testId: string): HTMLElement {
  const el = walkByTestId(root, testId);
  if (!el) throw new Error(`Missing data-testid="${testId}"`);
  return el;
}

describe('BooleanPanel', () => {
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

  function mountPanel(draft: BooleanDraft, canApply: boolean) {
    const onOperation = vi.fn();
    const onKeepTools = vi.fn();
    const onApply = vi.fn();
    const onCancel = vi.fn();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        <BooleanPanel
          contextName="Part 1"
          featureLabel="Boolean 1"
          draft={draft}
          bodies={BODIES}
          activePickSlot="tool"
          previewStats={{
            status: canApply ? 'ok' : 'incomplete',
            bodyCountBefore: 2,
            bodyCountAfter: canApply ? 1 : 2,
            volumeBeforeMm3: 4000,
            volumeAfterMm3: canApply ? 6000 : null,
            message: null,
          }}
          canApply={canApply}
          isDesktopInput={true}
          onOperation={onOperation}
          onClearTarget={vi.fn()}
          onRemoveTool={vi.fn()}
          onSetPickSlot={vi.fn()}
          onKeepTools={onKeepTools}
          onApply={onApply}
          onCancel={onCancel}
        />,
      );
    });
    return { el: container, onOperation, onKeepTools, onApply, onCancel };
  }

  it('renders solid-02 rows, operation and keep-tools switches, and keyboard navigation', () => {
    const { el, onOperation, onKeepTools, onApply, onCancel } = mountPanel(
      { operation: 'union', targetBodyId: 'ex-1', toolBodyIds: ['ex-2'], keepTools: false },
      true,
    );

    const panel = getByTestId(el, 'boolean-panel');
    expect(panel.textContent).toContain('Part 1 · 2 bodies');
    expect(panel.textContent).toContain('Boolean 1');
    expect(panel.textContent).toContain('Target body');
    expect(panel.textContent).toContain('Tool bodies');
    expect(panel.textContent).toContain('Keep tools');
    expect(getByTestId(el, 'boolean-result').textContent).toContain('Bodies 2 → 1');

    act(() => {
      getByTestId(el, 'boolean-op-subtract').click();
      getByTestId(el, 'boolean-keep-on').click();
    });
    expect(onOperation).toHaveBeenCalledWith('subtract');
    expect(onKeepTools).toHaveBeenCalledWith(true);

    const subtractBtn = getByTestId(el, 'boolean-op-subtract');
    act(() => {
      subtractBtn.focus();
      subtractBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(onApply).toHaveBeenCalledTimes(1);

    const applyBtn = getByTestId(el, 'boolean-apply') as HTMLButtonElement;
    act(() => {
      applyBtn.focus();
      panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    });
    expect(document.activeElement).not.toBeNull();

    act(() => {
      panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('blocks Enter apply when the draft is incomplete', () => {
    const { el, onApply } = mountPanel(
      { operation: 'union', targetBodyId: 'ex-1', toolBodyIds: [], keepTools: false },
      false,
    );
    const panel = getByTestId(el, 'boolean-panel');
    const applyBtn = getByTestId(el, 'boolean-apply') as HTMLButtonElement;
    expect(applyBtn.disabled).toBe(true);
    act(() => {
      panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(onApply).not.toHaveBeenCalled();
  });
});
