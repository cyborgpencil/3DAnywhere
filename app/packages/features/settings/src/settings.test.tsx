// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  StorageDiagnosticsModal,
  buildDiagnosticsJsonPayload,
  computeUsagePercent,
  formatBytesHuman,
  formatLastExportTime,
} from './index';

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

describe('settings feature (set-02)', () => {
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

  it('formats storage sizes, usage percentage, export time, and JSON diagnostics payload', () => {
    expect(formatBytesHuman(0)).toBe('0 B');
    expect(formatBytesHuman(512)).toBe('512 B');
    expect(formatBytesHuman(14.2 * 1024 * 1024)).toBe('14.2 MB');
    expect(formatBytesHuman(1.5 * 1024 * 1024 * 1024)).toBe('1.50 GB');

    expect(computeUsagePercent(null, null)).toBe(0);
    expect(computeUsagePercent(14.2, 256)).toBe(5.5);
    expect(computeUsagePercent(500, 200)).toBe(100);

    const now = new Date(2026, 11, 9, 10, 30, 0).getTime();
    expect(formatLastExportTime(null, now)).toBe('Not exported yet');
    expect(formatLastExportTime(now - 18 * 60_000, now)).toContain('Today,');
    expect(formatLastExportTime(now - 18 * 60_000, now)).toContain('18 min ago');

    const json = JSON.parse(
      buildDiagnosticsJsonPayload({
        appVersion: '0.1.0',
        entries: [{ ts: '2026-12-09T02:28:00Z', level: 'info', source: 'io', message: 'ok' }],
        byteLength: 120,
        maxBytes: 65536,
        maxEntries: 200,
      }),
    ) as { localOnly: boolean; entryCount: number; entries: readonly { message: string }[] };
    expect(json.localOnly).toBe(true);
    expect(json.entryCount).toBe(1);
    expect(json.entries[0]?.message).toBe('ok');
  });

  it('renders StorageDiagnosticsModal quota, counts, focus wrap, Escape, and action buttons', () => {
    const onManageSnapshots = vi.fn();
    const onExportLogJson = vi.fn();
    const onOpenDiagnostics = vi.fn();
    const onClose = vi.fn();
    const el = renderUi(
      <StorageDiagnosticsModal
        visible
        projectName="Bracket"
        usageBytes={14.2 * 1024 * 1024}
        quotaBytes={256 * 1024 * 1024}
        projectCount={3}
        snapshotCount={14}
        lastExportedAt={Date.now() - 120_000}
        logEntryCount={18}
        logMaxEntries={200}
        logByteLength={2048}
        logMaxBytes={65536}
        statusMessage="Exported .json"
        onManageSnapshots={onManageSnapshots}
        onExportLogJson={onExportLogJson}
        onOpenDiagnostics={onOpenDiagnostics}
        onClose={onClose}
      />,
    );

    expect(findByTestId(el, 'storage-diag-quota')?.textContent).toBe(
      '14.2 MB used · 241.8 MB free',
    );
    expect(findByTestId(el, 'storage-diag-counts')?.textContent).toBe('3 projects · 14 snapshots');
    expect(findByTestId(el, 'storage-diag-last-export')?.textContent).toContain('2 min ago');
    expect(findByTestId(el, 'storage-diag-log-stats')?.textContent).toContain('18 / 200 entries');
    expect(findByTestId(el, 'storage-diag-status')?.textContent).toBe('Exported .json');

    const modal = findByTestId(el, 'storage-diagnostics-modal') as HTMLElement;
    const openDiagBtn = findByTestId(el, 'storage-diag-open-diagnostics') as HTMLButtonElement;
    const closeBtn = findByTestId(el, 'storage-diag-close') as HTMLButtonElement;
    const snapshotsBtn = findByTestId(el, 'storage-diag-snapshots') as HTMLButtonElement;
    const exportJsonBtn = findByTestId(el, 'storage-diag-export-json') as HTMLButtonElement;

    expect(document.activeElement).toBe(openDiagBtn);

    act(() => {
      modal.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
      );
    });
    expect(document.activeElement).toBe(closeBtn);

    act(() => {
      snapshotsBtn.click();
      exportJsonBtn.click();
      openDiagBtn.click();
    });
    expect(onManageSnapshots).toHaveBeenCalledTimes(1);
    expect(onExportLogJson).toHaveBeenCalledTimes(1);
    expect(onOpenDiagnostics).toHaveBeenCalledTimes(1);

    act(() => {
      modal.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('handles unavailable browser storage quota gracefully', () => {
    const el = renderUi(
      <StorageDiagnosticsModal
        visible
        projectName="Untitled"
        usageBytes={null}
        quotaBytes={null}
        projectCount={1}
        snapshotCount={0}
        lastExportedAt={null}
        logEntryCount={0}
        logMaxEntries={200}
        logByteLength={0}
        logMaxBytes={65536}
        statusMessage={null}
        onManageSnapshots={vi.fn()}
        onExportLogJson={vi.fn()}
        onOpenDiagnostics={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(findByTestId(el, 'storage-diag-quota')?.textContent).toBe(
      'Quota unavailable in this browser',
    );
    expect(findByTestId(el, 'storage-diag-counts')?.textContent).toBe('1 project · 0 snapshots');
    expect(findByTestId(el, 'storage-diag-last-export')?.textContent).toBe('Not exported yet');
  });
});
