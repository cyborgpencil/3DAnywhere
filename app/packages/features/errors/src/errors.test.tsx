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

  it('captures only canvas pixels inside world-view-canvas', () => {
    const shell = document.createElement('div');
    shell.setAttribute('data-testid', 'world-view-canvas');
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 48;
    vi.spyOn(canvas, 'toDataURL').mockReturnValue('data:image/png;base64,ZmFrZQ==');
    shell.appendChild(canvas);

    const shot = captureCanvasOnlyPng(shell);
    expect(shot).toEqual({
      dataUrl: 'data:image/png;base64,ZmFrZQ==',
      width: 64,
      height: 48,
    });
  });

  it('renders RebuildFailedBanner, KernelCrashModal, CorruptFileModal, and DiagnosticsModal', () => {
    const onRetry = vi.fn();
    const onDiagnostics = vi.fn();
    const onDismiss = vi.fn();
    const onClose = vi.fn();
    const el = renderUi(
      <>
        <RebuildFailedBanner
          visible
          featureLabel="Extrude 1"
          message="Profile self-intersects"
          onRetry={onRetry}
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

    expect(findByTestId(el, 'rebuild-failed-banner')?.textContent).toContain(
      'Previous solid kept.',
    );
    expect(findByTestId(el, 'kernel-crash-modal')?.textContent).toContain(
      'Your document and recent autosaves are safe.',
    );
    expect(findByTestId(el, 'corrupt-file-modal')?.textContent).toContain(
      'Your current project was not changed.',
    );
    expect(findByTestId(el, 'diagnostics-log')?.textContent).toContain('failed <path>');
  });
});
