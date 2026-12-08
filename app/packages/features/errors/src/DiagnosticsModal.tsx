import { useRef, type ReactElement, type RefObject } from 'react';
import { useDialogAutoFocus } from '@3da/ui';
import type { CanvasScreenshotResult } from './captureCanvasScreenshot';
import './errors.css';

export type DiagnosticsModalProps = {
  readonly visible: boolean;
  readonly logText: string;
  readonly entryCount: number;
  readonly byteLength: number;
  readonly maxBytes: number;
  readonly screenshot: CanvasScreenshotResult | null;
  readonly shareSupported: boolean;
  readonly statusMessage: string | null;
  readonly onRefreshScreenshot: () => void;
  readonly onCopyLog: () => void;
  readonly onDownloadLog: () => void;
  readonly onShareLog?: (() => void) | undefined;
  readonly onClearLog: () => void;
  readonly onClose: () => void;
};

function DiagnosticsHeader({
  closeRef,
  onClose,
}: {
  readonly closeRef: RefObject<HTMLButtonElement | null>;
  readonly onClose: () => void;
}): ReactElement {
  return (
    <div className="diag-hd">
      <div>
        <h2 className="err-modal__title">Diagnostics</h2>
        <p className="diag-privacy" data-testid="diagnostics-privacy">
          Local only. Canvas pixels only — no menus or file names. Log strips local paths and
          emails.
        </p>
      </div>
      <button
        ref={closeRef}
        type="button"
        className="err-btn"
        data-testid="diagnostics-close"
        onClick={onClose}
      >
        Close
      </button>
    </div>
  );
}

function ScreenshotPreview({
  screenshot,
  onRefresh,
}: {
  readonly screenshot: CanvasScreenshotResult | null;
  readonly onRefresh: () => void;
}): ReactElement {
  return (
    <div className="diag-shot-box">
      <div className="diag-shot-hd">
        <span>Canvas screenshot (3D view only)</span>
        <button
          type="button"
          className="err-btn"
          data-testid="diagnostics-refresh-shot"
          onClick={onRefresh}
        >
          Refresh shot
        </button>
      </div>
      {screenshot ? (
        <img
          src={screenshot.dataUrl}
          alt="3D canvas preview"
          className="diag-shot-img"
          data-testid="diagnostics-screenshot"
        />
      ) : (
        <div className="diag-shot-empty" data-testid="diagnostics-screenshot-empty">
          3D canvas preview unavailable (Open a Part view or sketch to capture canvas pixels).
        </div>
      )}
    </div>
  );
}

function DiagnosticsActions({
  shareSupported,
  onCopyLog,
  onDownloadLog,
  onShareLog,
  onClearLog,
}: Pick<
  DiagnosticsModalProps,
  'shareSupported' | 'onCopyLog' | 'onDownloadLog' | 'onShareLog' | 'onClearLog'
>): ReactElement {
  return (
    <div className="err-modal__actions">
      <button
        type="button"
        className="err-btn err-btn--primary"
        data-testid="diagnostics-copy"
        onClick={onCopyLog}
      >
        Copy log
      </button>
      <button
        type="button"
        className="err-btn"
        data-testid="diagnostics-download"
        onClick={onDownloadLog}
      >
        Download
      </button>
      <button
        type="button"
        className="err-btn"
        disabled={!shareSupported}
        data-testid="diagnostics-share"
        data-tooltip={
          shareSupported
            ? undefined
            : 'System share sheet is unavailable in this browser; use Download or Copy.'
        }
        onClick={shareSupported ? onShareLog : undefined}
      >
        Share…
      </button>
      <button
        type="button"
        className="err-btn"
        data-testid="diagnostics-clear"
        onClick={onClearLog}
      >
        Clear
      </button>
    </div>
  );
}

/** Local Diagnostics modal (err-05): scrubbed ring-buffer log + canvas-only screenshot. */
export function DiagnosticsModal({
  visible,
  logText,
  entryCount,
  byteLength,
  maxBytes,
  screenshot,
  shareSupported,
  statusMessage,
  onRefreshScreenshot,
  onCopyLog,
  onDownloadLog,
  onShareLog,
  onClearLog,
  onClose,
}: DiagnosticsModalProps): ReactElement | null {
  const dialogRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useDialogAutoFocus(dialogRef, {
    active: visible,
    initialFocusRef: closeRef,
    trapFocus: true,
    onEscape: onClose,
  });
  if (!visible) {
    return null;
  }

  const sizeKiB = (byteLength / 1024).toFixed(1);
  const maxKiB = Math.round(maxBytes / 1024);

  return (
    <div className="err-backdrop">
      <section
        ref={dialogRef}
        tabIndex={-1}
        className="err-modal diag-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Diagnostics"
        data-testid="diagnostics-modal"
      >
        <DiagnosticsHeader closeRef={closeRef} onClose={onClose} />
        <ScreenshotPreview screenshot={screenshot} onRefresh={onRefreshScreenshot} />
        <div className="diag-log-hd">
          <span>
            Recent events ({String(entryCount)} entries · {sizeKiB} / {String(maxKiB)} KiB)
          </span>
          {statusMessage ? (
            <span className="diag-status" data-testid="diagnostics-status">
              {statusMessage}
            </span>
          ) : null}
        </div>
        <pre className="diag-log" data-testid="diagnostics-log">
          {logText || 'No diagnostic events recorded in this session.'}
        </pre>
        <DiagnosticsActions
          shareSupported={shareSupported}
          onCopyLog={onCopyLog}
          onDownloadLog={onDownloadLog}
          onShareLog={onShareLog}
          onClearLog={onClearLog}
        />
      </section>
    </div>
  );
}
