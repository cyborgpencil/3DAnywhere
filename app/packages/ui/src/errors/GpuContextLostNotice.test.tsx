// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GpuContextLostNotice } from './GpuContextLostNotice';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function findByTestId(root: Element, testId: string): Element | null {
  for (const child of Array.from(root.children)) {
    if (child.getAttribute('data-testid') === testId) return child;
    const nested = findByTestId(child, testId);
    if (nested) return nested;
  }
  return null;
}

describe('GpuContextLostNotice', () => {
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

  function renderNotice(element: React.ReactElement): HTMLDivElement {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(element);
    });
    return container;
  }

  it('renders nothing when visible is false', () => {
    const el = renderNotice(<GpuContextLostNotice visible={false} onRetry={() => undefined} />);
    expect(findByTestId(el, 'gpu-context-lost-notice')).toBeNull();
  });

  it('renders plain-language lost-graphics alert with Retry and optional Copy error report', () => {
    const onRetry = vi.fn();
    const onCopyReport = vi.fn();
    const el = renderNotice(
      <GpuContextLostNotice visible lossCount={1} onRetry={onRetry} onCopyReport={onCopyReport} />,
    );

    const card = findByTestId(el, 'gpu-context-lost-notice');
    expect(card?.getAttribute('role')).toBe('alert');
    expect(card?.getAttribute('data-quality-mode')).toBe('normal');
    expect(card?.getAttribute('data-loss-count')).toBe('1');
    expect(card?.textContent).toContain('3D graphics paused');
    expect(findByTestId(el, 'gpu-context-quality-badge')).toBeNull();

    const retryBtn = findByTestId(el, 'gpu-context-retry') as HTMLButtonElement;
    expect(retryBtn.textContent).toBe('Retry');
    act(() => {
      retryBtn.click();
    });
    expect(onRetry).toHaveBeenCalledTimes(1);

    const copyBtn = findByTestId(el, 'gpu-context-copy-report') as HTMLButtonElement;
    act(() => {
      copyBtn.click();
    });
    expect(onCopyReport).toHaveBeenCalledTimes(1);
  });

  it('shows Lower quality badge after repeat loss and disables Retry while restoring', () => {
    const el = renderNotice(
      <GpuContextLostNotice
        visible
        lowQualityFallback
        lossCount={2}
        retrying
        copyStatus="Copied"
        onRetry={() => undefined}
        onCopyReport={() => undefined}
      />,
    );

    const card = findByTestId(el, 'gpu-context-lost-notice');
    expect(card?.getAttribute('data-quality-mode')).toBe('low');
    expect(card?.getAttribute('data-loss-count')).toBe('2');
    expect(findByTestId(el, 'gpu-context-quality-badge')?.textContent).toBe('Lower quality');

    const retryBtn = findByTestId(el, 'gpu-context-retry') as HTMLButtonElement;
    expect(retryBtn.disabled).toBe(true);
    expect(retryBtn.textContent).toBe('Retrying…');
    expect(findByTestId(el, 'gpu-context-copy-report')?.textContent).toBe('Copied');
  });
});
