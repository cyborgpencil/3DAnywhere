// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CorruptFileModal,
  DiagnosticsModal,
  KernelCrashModal,
  RebuildFailedBanner,
  captureCanvasOnlyPng,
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

describe('errors feature components', () => {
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

  it('captures only canvas pixels inside world-view-canvas and dispatches prepare-capture', () => {
    const shell = document.createElement('div');
    shell.setAttribute('data-testid', 'world-view-canvas');
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 48;
    const events: string[] = [];
    canvas.addEventListener('3da:prepare-capture', () => {
      events.push('prepare');
    });
    vi.spyOn(canvas, 'toDataURL').mockImplementation(() => {
      events.push('toDataURL');
      return 'data:image/png;base64,ZmFrZQ==';
    });
    shell.appendChild(canvas);

    const shot = captureCanvasOnlyPng(shell);
    expect(events).toEqual(['prepare', 'toDataURL']);
    expect(shot).toEqual({
      dataUrl: 'data:image/png;base64,ZmFrZQ==',
      width: 64,
      height: 48,
    });
  });

  it('renders RebuildFailedBanner with Edit feature, KernelCrashModal, CorruptFileModal, and DiagnosticsModal', () => {
    const onRetry = vi.fn();
    const onEditFeature = vi.fn();
    const onDiagnostics = vi.fn();
    const onDismiss = vi.fn();
    const onClose = vi.fn();
    const el = renderUi(
      <>
        <RebuildFailedBanner
          visible
          featureLabel="Fillet 1"
          message="Profile self-intersects"
          onRetry={onRetry}
          onEditFeature={onEditFeature}
          onDiagnostics={onDiagnostics}
          onDismiss={onDismiss}
        />
        <KernelCrashModal
          visible
          message="Worker timed out"
          onRetry={onRetry}
          onDiagnostics={onDiagnostics}
          onDismiss={onDismiss}
        />
        <CorruptFileModal
          visible
          fileName="broken.3da"
          message="Invalid zip archive"
          onTryAnotherFile={vi.fn()}
          onDiagnostics={onDiagnostics}
          onClose={onClose}
        />
        <DiagnosticsModal
          visible
          logText="[2026-12-08] [error] [io] failed <path>"
          entryCount={1}
          byteLength={38}
          maxBytes={65536}
          screenshot={null}
          shareSupported={false}
          statusMessage={null}
          onRefreshScreenshot={vi.fn()}
          onCopyLog={vi.fn()}
          onDownloadLog={vi.fn()}
          onClearLog={vi.fn()}
          onClose={onClose}
        />
      </>,
    );

    const banner = findByTestId(el, 'rebuild-failed-banner');
    expect(banner?.textContent).toContain('Rebuild failed on Fillet 1');
    expect(banner?.textContent).toContain('Previous solid kept.');
    const editBtn = findByTestId(el, 'rebuild-failed-edit') as HTMLButtonElement;
    expect(editBtn.textContent).toBe('Edit Fillet 1');
    act(() => {
      editBtn.click();
    });
    expect(onEditFeature).toHaveBeenCalledTimes(1);

    expect(findByTestId(el, 'kernel-crash-modal')?.textContent).toContain(
      'Your document and recent autosaves are safe.',
    );
    expect(findByTestId(el, 'corrupt-file-modal')?.textContent).toContain(
      'Your current project was not changed.',
    );
    expect(findByTestId(el, 'diagnostics-log')?.textContent).toContain('failed <path>');
  });

  it('wraps Tab focus and handles Escape in KernelCrashModal and CorruptFileModal', () => {
    const onDismiss = vi.fn();
    const el = renderUi(
      <KernelCrashModal
        visible
        message="Worker timed out"
        onRetry={vi.fn()}
        onExportProject={vi.fn()}
        onOpenSnapshots={vi.fn()}
        onDiagnostics={vi.fn()}
        onDismiss={onDismiss}
      />,
    );

    const modal = findByTestId(el, 'kernel-crash-modal') as HTMLElement;
    const retryBtn = findByTestId(el, 'kernel-crash-retry') as HTMLButtonElement;
    const dismissBtn = findByTestId(el, 'kernel-crash-dismiss') as HTMLButtonElement;
    expect(document.activeElement).toBe(retryBtn);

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
    expect(document.activeElement).toBe(retryBtn);

    act(() => {
      modal.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('toggles canvas-only screenshot preview and exposes disabled Share tooltip in DiagnosticsModal', () => {
    const onRefresh = vi.fn();
    const onCopy = vi.fn();
    const onClose = vi.fn();
    const el = renderUi(
      <DiagnosticsModal
        visible
        logText="[2026-12-08] [info] [kernel] ready"
        entryCount={1}
        byteLength={34}
        maxBytes={65536}
        screenshot={{ dataUrl: 'data:image/png;base64,ZmFrZQ==', width: 64, height: 48 }}
        shareSupported={false}
        statusMessage="Copied"
        onRefreshScreenshot={onRefresh}
        onCopyLog={onCopy}
        onDownloadLog={vi.fn()}
        onClearLog={vi.fn()}
        onClose={onClose}
      />,
    );

    expect(findByTestId(el, 'diagnostics-screenshot')).not.toBeNull();
    const shareBtn = findByTestId(el, 'diagnostics-share') as HTMLButtonElement;
    expect(shareBtn.disabled).toBe(true);
    expect(shareBtn.getAttribute('data-tooltip')).toContain('System share sheet is unavailable');

    const toggleBtn = findByTestId(el, 'diagnostics-toggle-shot') as HTMLButtonElement;
    act(() => {
      toggleBtn.click();
    });
    expect(findByTestId(el, 'diagnostics-screenshot')).toBeNull();
    expect(findByTestId(el, 'diagnostics-screenshot-hidden')).not.toBeNull();

    act(() => {
      toggleBtn.click();
    });
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(findByTestId(el, 'diagnostics-screenshot')).not.toBeNull();
  });
});
