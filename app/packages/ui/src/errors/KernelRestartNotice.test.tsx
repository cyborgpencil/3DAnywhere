// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KernelRestartNotice } from './KernelRestartNotice';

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

describe('KernelRestartNotice', () => {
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

  it('renders Model restored for crash/timeout and Memory refreshed for heap-recycle', () => {
    const el = renderNotice(
      <KernelRestartNotice visible reason="crash" onDismiss={() => undefined} />,
    );
    expect(findByTestId(el, 'kernel-restart-notice')).not.toBeNull();
    expect(findByTestId(el, 'kernel-restart-detail')?.textContent).toBe('Model restored');

    act(() => {
      root?.render(
        <KernelRestartNotice visible reason="heap-recycle" onDismiss={() => undefined} />,
      );
    });
    expect(findByTestId(el, 'kernel-restart-detail')?.textContent).toBe('Memory refreshed');
  });

  it('fires dismiss callback cleanly on button click and returns null when hidden', () => {
    const onDismiss = vi.fn();
    const el = renderNotice(<KernelRestartNotice visible reason="timeout" onDismiss={onDismiss} />);
    const btn = findByTestId(el, 'kernel-restart-dismiss') as HTMLButtonElement;
    act(() => {
      btn.click();
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);

    act(() => {
      root?.render(<KernelRestartNotice visible={false} reason="crash" onDismiss={onDismiss} />);
    });
    expect(findByTestId(el, 'kernel-restart-notice')).toBeNull();
  });
});
