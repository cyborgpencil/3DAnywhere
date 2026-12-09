// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StorageFullBanner } from './StorageFullBanner';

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

describe('StorageFullBanner', () => {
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

  function renderUi(el: React.ReactElement): HTMLDivElement {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(el);
    });
    return container;
  }

  it('traps Tab focus, handles Escape, and triggers export, snapshots, and diagnostics', () => {
    const onExport = vi.fn();
    const onSnapshots = vi.fn();
    const onDiagnostics = vi.fn();
    const onDismiss = vi.fn();
    const el = renderUi(
      <StorageFullBanner
        visible
        message="This browser has no space left for new snapshots or autosave writes."
        onExportProject={onExport}
        onManageSnapshots={onSnapshots}
        onDiagnostics={onDiagnostics}
        onDismiss={onDismiss}
      />,
    );

    const modal = findByTestId(el, 'storage-full-banner') as HTMLElement;
    const exportBtn = findByTestId(el, 'storage-full-export') as HTMLButtonElement;
    const dismissBtn = findByTestId(el, 'storage-full-dismiss') as HTMLButtonElement;
    const snapshotsBtn = findByTestId(el, 'storage-full-snapshots') as HTMLButtonElement;
    const diagBtn = findByTestId(el, 'storage-full-diagnostics') as HTMLButtonElement;

    expect(modal.textContent).toContain('Browser storage is full');
    expect(modal.textContent).toContain('Your open model in memory is intact.');
    expect(document.activeElement).toBe(exportBtn);

    act(() => {
      modal.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
      );
    });
    expect(document.activeElement).toBe(dismissBtn);

    act(() => {
      modal.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Tab',
          shiftKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    expect(document.activeElement).toBe(exportBtn);

    act(() => {
      exportBtn.click();
      snapshotsBtn.click();
      diagBtn.click();
    });
    expect(onExport).toHaveBeenCalledTimes(1);
    expect(onSnapshots).toHaveBeenCalledTimes(1);
    expect(onDiagnostics).toHaveBeenCalledTimes(1);

    act(() => {
      modal.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
