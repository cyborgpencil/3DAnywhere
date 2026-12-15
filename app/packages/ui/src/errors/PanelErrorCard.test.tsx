// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PanelErrorCard } from './PanelErrorCard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function findByTestId(root: Element, testId: string): Element | null {
  for (const child of Array.from(root.children)) {
    if (child.getAttribute('data-testid') === testId) {
      return child;
    }
    const nested = findByTestId(child, testId);
    if (nested) {
      return nested;
    }
  }
  return null;
}

describe('PanelErrorCard', () => {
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

  function renderCard(element: React.ReactElement): HTMLDivElement {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(element);
    });
    return container;
  }

  it('renders scrubbed error message, Reload this panel action, and optional Copy error report', () => {
    const onReload = vi.fn();
    const onCopyReport = vi.fn();
    const el = renderCard(
      <PanelErrorCard
        boundaryId="outliner"
        panelLabel="Outliner"
        errorMessage="Render error in <path>"
        placement="panel"
        onReload={onReload}
        onCopyReport={onCopyReport}
      />,
    );

    const card = findByTestId(el, 'panel-error-card');
    expect(card?.getAttribute('data-boundary-id')).toBe('outliner');
    expect(card?.textContent).toContain('Outliner ran into a problem');
    expect(findByTestId(el, 'panel-error-message')?.textContent).toBe('Render error in <path>');

    const reloadBtn = findByTestId(el, 'panel-error-reload') as HTMLButtonElement;
    expect(reloadBtn.textContent).toBe('Reload this panel');
    act(() => {
      reloadBtn.click();
    });
    expect(onReload).toHaveBeenCalledTimes(1);

    const copyBtn = findByTestId(el, 'panel-error-copy-report') as HTMLButtonElement;
    act(() => {
      copyBtn.click();
    });
    expect(onCopyReport).toHaveBeenCalledTimes(1);
  });

  it('shows saving state while flushing autosave before reload', () => {
    const el = renderCard(
      <PanelErrorCard
        boundaryId="cam-workspace"
        panelLabel="CAM"
        errorMessage="Unexpected state"
        placement="workspace"
        reloading
        copyStatus="Copied"
        onReload={() => undefined}
        onCopyReport={() => undefined}
      />,
    );

    const reloadBtn = findByTestId(el, 'panel-error-reload') as HTMLButtonElement;
    expect(reloadBtn.disabled).toBe(true);
    expect(reloadBtn.textContent).toBe('Saving…');
    expect(el.textContent).toContain('Saving your work before reloading…');
    expect(findByTestId(el, 'panel-error-copy-report')?.textContent).toBe('Copied');
  });
});
