import { useRef, type ReactElement, type RefObject } from 'react';
import { useDialogAutoFocus } from '@3da/ui';
import './errors.css';

export type RebuildFailedBannerProps = {
  readonly visible: boolean;
  readonly featureLabel?: string | null | undefined;
  readonly message: string;
  readonly onRetry: () => void;
  readonly onEditFeature?: (() => void) | undefined;
  readonly onDiagnostics: () => void;
  readonly onDismiss: () => void;
};

/** Non-blocking warning banner (err-01) keeping the previous valid solid visible on rebuild failure. */
export function RebuildFailedBanner({
  visible,
  featureLabel,
  message,
  onRetry,
  onEditFeature,
  onDiagnostics,
  onDismiss,
}: RebuildFailedBannerProps): ReactElement | null {
  if (!visible) {
    return null;
  }
  return (
    <section
      className="err-banner"
      role="status"
      aria-label="Rebuild failed"
      data-testid="rebuild-failed-banner"
    >
      <div className="err-banner__head">
        <strong className="err-banner__title">
          Rebuild failed{featureLabel ? ` (${featureLabel})` : ''}
        </strong>
        <span className="err-banner__safe">Previous solid kept.</span>
      </div>
      <p className="err-banner__msg" data-testid="rebuild-failed-message">
        {message}
      </p>
      <div className="err-banner__actions">
        <button
          type="button"
          className="err-btn err-btn--primary"
          data-testid="rebuild-failed-retry"
          onClick={onRetry}
        >
          Retry
        </button>
        {onEditFeature ? (
          <button
            type="button"
            className="err-btn"
            data-testid="rebuild-failed-edit"
            onClick={onEditFeature}
          >
            Edit feature
          </button>
        ) : null}
        <button
          type="button"
          className="err-btn"
          data-testid="rebuild-failed-diagnostics"
          onClick={onDiagnostics}
        >
          Diagnostics…
        </button>
        <button
          type="button"
          className="err-btn"
          data-testid="rebuild-failed-dismiss"
          onClick={onDismiss}
        >
          Dismiss
        </button>
      </div>
    </section>
  );
}

export type KernelCrashModalProps = {
  readonly visible: boolean;
  readonly message: string;
  readonly onRetry: () => void;
  readonly onExportProject?: (() => void) | undefined;
  readonly onOpenSnapshots?: (() => void) | undefined;
  readonly onDiagnostics: () => void;
  readonly onDismiss: () => void;
};

function KernelCrashActions({
  retryRef,
  onRetry,
  onExportProject,
  onOpenSnapshots,
  onDiagnostics,
  onDismiss,
}: Omit<KernelCrashModalProps, 'visible' | 'message'> & {
  readonly retryRef: RefObject<HTMLButtonElement | null>;
}): ReactElement {
  return (
    <div className="err-modal__actions">
      <button
        ref={retryRef}
        type="button"
        className="err-btn err-btn--primary"
        data-testid="kernel-crash-retry"
        onClick={onRetry}
      >
        Retry
      </button>
      {onExportProject ? (
        <button
          type="button"
          className="err-btn"
          data-testid="kernel-crash-export"
          onClick={onExportProject}
        >
          Export .3da
        </button>
      ) : null}
      {onOpenSnapshots ? (
        <button
          type="button"
          className="err-btn"
          data-testid="kernel-crash-snapshot"
          onClick={onOpenSnapshots}
        >
          Open a snapshot
        </button>
      ) : null}
      <button
        type="button"
        className="err-btn"
        data-testid="kernel-crash-diagnostics"
        onClick={onDiagnostics}
      >
        Diagnostics…
      </button>
      <button
        type="button"
        className="err-btn"
        data-testid="kernel-crash-dismiss"
        onClick={onDismiss}
      >
        Dismiss
      </button>
    </div>
  );
}

/** Kernel crash/timeout recovery dialog (err-02) assuring safe document state with recovery actions. */
export function KernelCrashModal({
  visible,
  message,
  onRetry,
  onExportProject,
  onOpenSnapshots,
  onDiagnostics,
  onDismiss,
}: KernelCrashModalProps): ReactElement | null {
  const dialogRef = useRef<HTMLElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  useDialogAutoFocus(dialogRef, {
    active: visible,
    initialFocusRef: retryRef,
    trapFocus: true,
    onEscape: onDismiss,
  });
  if (!visible) {
    return null;
  }
  return (
    <div className="err-backdrop">
      <section
        ref={dialogRef}
        tabIndex={-1}
        className="err-modal"
        role="alertdialog"
        aria-modal="true"
        aria-label="3D engine stopped"
        data-testid="kernel-crash-modal"
      >
        <h2 className="err-modal__title">3D engine stopped</h2>
        <p className="err-modal__body" data-testid="kernel-crash-message">
          {message}
        </p>
        <p className="err-modal__safe">Your document and recent autosaves are safe.</p>
        <KernelCrashActions
          retryRef={retryRef}
          onRetry={onRetry}
          onExportProject={onExportProject}
          onOpenSnapshots={onOpenSnapshots}
          onDiagnostics={onDiagnostics}
          onDismiss={onDismiss}
        />
      </section>
    </div>
  );
}

export type CorruptFileModalProps = {
  readonly visible: boolean;
  readonly fileName: string;
  readonly message: string;
  readonly onTryAnotherFile: () => void;
  readonly onOpenSnapshots?: (() => void) | undefined;
  readonly onDiagnostics: () => void;
  readonly onClose: () => void;
};

function CorruptFileActions({
  closeRef,
  onTryAnotherFile,
  onOpenSnapshots,
  onDiagnostics,
  onClose,
}: Omit<CorruptFileModalProps, 'visible' | 'fileName' | 'message'> & {
  readonly closeRef: RefObject<HTMLButtonElement | null>;
}): ReactElement {
  return (
    <div className="err-modal__actions">
      <button
        type="button"
        className="err-btn err-btn--primary"
        data-testid="corrupt-file-try-another"
        onClick={onTryAnotherFile}
      >
        Try another file…
      </button>
      {onOpenSnapshots ? (
        <button
          type="button"
          className="err-btn"
          data-testid="corrupt-file-snapshot"
          onClick={onOpenSnapshots}
        >
          Open a snapshot
        </button>
      ) : null}
      <button
        type="button"
        className="err-btn"
        data-testid="corrupt-file-diagnostics"
        onClick={onDiagnostics}
      >
        Diagnostics…
      </button>
      <button
        ref={closeRef}
        type="button"
        className="err-btn"
        data-testid="corrupt-file-close"
        onClick={onClose}
      >
        Close
      </button>
    </div>
  );
}

/** Rejected/corrupt file modal (err-04) preserving the current project untouched. */
export function CorruptFileModal({
  visible,
  fileName,
  message,
  onTryAnotherFile,
  onOpenSnapshots,
  onDiagnostics,
  onClose,
}: CorruptFileModalProps): ReactElement | null {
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
  return (
    <div className="err-backdrop">
      <section
        ref={dialogRef}
        tabIndex={-1}
        className="err-modal"
        role="alertdialog"
        aria-modal="true"
        aria-label="Couldn't open file"
        data-testid="corrupt-file-modal"
      >
        <h2 className="err-modal__title">Couldn&apos;t open file</h2>
        <p className="err-modal__body">
          <strong>{fileName}</strong> could not be read.
        </p>
        <p className="err-modal__reason" data-testid="corrupt-file-message">
          {message}
        </p>
        <p className="err-modal__safe">Your current project was not changed.</p>
        <CorruptFileActions
          closeRef={closeRef}
          onTryAnotherFile={onTryAnotherFile}
          onOpenSnapshots={onOpenSnapshots}
          onDiagnostics={onDiagnostics}
          onClose={onClose}
        />
      </section>
    </div>
  );
}
