// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StorageQuotaWarningNotice } from './StorageQuotaWarningNotice';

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

describe('StorageQuotaWarningNotice', () => {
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

  it('renders percentage, usage summary, actions, and hides when visible=false', () => {
    const onExportProject = vi.fn();
    const onManageSnapshots = vi.fn();
    const onDismiss = vi.fn();
    const el = renderNotice(
      <StorageQuotaWarningNotice
        visible
        percentUsed={84}
        usageSummary="84.0 MB of 100.0 MB used"
        onExportProject={onExportProject}
        onManageSnapshots={onManageSnapshots}
        onDismiss={onDismiss}
      />,
    );

    expect(findByTestId(el, 'storage-quota-warning')).not.toBeNull();
    expect(findByTestId(el, 'storage-quota-warning-title')?.textContent).toBe('Storage 84% full');
    expect(findByTestId(el, 'storage-quota-warning-detail')?.textContent).toContain(
      '84.0 MB of 100.0 MB used',
    );

    act(() => {
      (findByTestId(el, 'storage-quota-warning-export') as HTMLButtonElement).click();
      (findByTestId(el, 'storage-quota-warning-snapshots') as HTMLButtonElement).click();
      (findByTestId(el, 'storage-quota-warning-dismiss') as HTMLButtonElement).click();
    });
    expect(onExportProject).toHaveBeenCalledTimes(1);
    expect(onManageSnapshots).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);

    act(() => {
      root?.render(
        <StorageQuotaWarningNotice
          visible={false}
          percentUsed={84}
          usageSummary="84.0 MB of 100.0 MB used"
          onDismiss={onDismiss}
        />,
      );
    });
    expect(findByTestId(el, 'storage-quota-warning')).toBeNull();
  });
});
