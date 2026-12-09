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
  const title = featureLabel ? `Rebuild failed on ${featureLabel}` : 'Rebuild failed';
  const editLabel = featureLabel ? `Edit ${featureLabel}` : 'Edit feature';
  return (
    <section
      className="err-banner"
      role="status"
      aria-label="Rebuild failed"
      data-testid="rebuild-failed-banner"
    >
      <span className="err-banner__icon" aria-hidden="true">
        ⚠
      </span>
      <div className="err-banner__text">
        <div className="err-banner__head">
          <strong className="err-banner__title">{title}</strong>
          <span className="err-banner__safe">Previous solid kept.</span>
        </div>
        <p className="err-banner__msg" data-testid="rebuild-failed-message">
          {message}
        </p>
      </div>
      <div className="err-banner__actions">
        <button
          type="button"
          className="err-btn err-btn--warn"
          data-testid="rebuild-failed-retry"
          data-tooltip="Re-run model rebuild"
          onClick={onRetry}
        >
          Retry
        </button>
        {onEditFeature ? (
          <button
            type="button"
            className="err-btn"
            data-testid="rebuild-failed-edit"
            data-tooltip="Open Features timeline to edit this feature"
            onClick={onEditFeature}
          >
            {editLabel}
          </button>
        ) : null}
        <button
          type="button"
          className="err-btn"
          data-testid="rebuild-failed-diagnostics"
          data-tooltip="Open local diagnostics log and canvas screenshot"
          onClick={onDiagnostics}
        >
          Diagnostics…
        </button>
        <button
          type="button"
          className="err-btn"
          data-testid="rebuild-failed-dismiss"
          data-tooltip="Dismiss rebuild warning"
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
        type="button"
        className="err-btn"
        data-testid="kernel-crash-dismiss"
        data-tooltip="Dismiss dialog (Esc)"
        onClick={onDismiss}
      >
        Dismiss
      </button>
      <button
        type="button"
        className="err-btn"
        data-testid="kernel-crash-diagnostics"
        data-tooltip="Open local diagnostics log and canvas screenshot"
        onClick={onDiagnostics}
      >
        Diagnostics…
      </button>
      {onOpenSnapshots ? (
        <button
          type="button"
          className="err-btn"
          data-testid="kernel-crash-snapshot"
          data-tooltip="Open recent snapshots in Settings"
          onClick={onOpenSnapshots}
        >
          Open a snapshot
        </button>
      ) : null}
      {onExportProject ? (
        <button
          type="button"
          className="err-btn"
          data-testid="kernel-crash-export"
          data-tooltip="Download a durable .3da backup"
          onClick={onExportProject}
        >
          Export .3da
        </button>
      ) : null}
      <button
        ref={retryRef}
        type="button"
        className="err-btn err-btn--primary"
        data-testid="kernel-crash-retry"
        data-tooltip="Restart the 3D geometry worker"
        onClick={onRetry}
      >
        Retry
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
        <div className="err-modal__hd">
          <h2 className="err-modal__title err-modal__title--warn">⚠ 3D engine stopped</h2>
          <span className="err-modal__tag">Document safe</span>
        </div>
        <div className="err-box err-box--err">
          <p className="err-modal__body" data-testid="kernel-crash-message">
            {message}
          </p>
        </div>
        <div className="err-box err-box--safe">
          <p className="err-modal__safe">
            <strong>Your work is safe:</strong> Your document and recent autosaves are safe.
          </p>
        </div>
        <KernelCrashActions
          retryRef={retryRef}
          onRetry={onRetry}
          onExportProject={onExportProject}
          onOpenSnapshots={onOpenSnapshots}
          onDiagnostics={onDiagnostics}
          onDismiss={onDismiss}
        />
        <div className="err-modal__foot">
          <span>No raw error codes or stack traces on screen</span>
        </div>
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
        ref={closeRef}
        type="button"
        className="err-btn"
        data-testid="corrupt-file-close"
        data-tooltip="Close dialog (Esc)"
        onClick={onClose}
      >
        Close
      </button>
      <button
        type="button"
        className="err-btn"
        data-testid="corrupt-file-diagnostics"
        data-tooltip="Open local diagnostics log"
        onClick={onDiagnostics}
      >
        Diagnostics…
      </button>
      {onOpenSnapshots ? (
        <button
          type="button"
          className="err-btn"
          data-testid="corrupt-file-snapshot"
          data-tooltip="Restore an earlier snapshot"
          onClick={onOpenSnapshots}
        >
          Open a snapshot
        </button>
      ) : null}
      <button
        type="button"
        className="err-btn err-btn--primary"
        data-testid="corrupt-file-try-another"
        data-tooltip="Choose another .3da or mesh file"
        onClick={onTryAnotherFile}
      >
        Try another file…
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
        <div className="err-modal__hd">
          <h2 className="err-modal__title err-modal__title--danger">Couldn&apos;t open file</h2>
          <span className="err-modal__tag">{fileName}</span>
        </div>
        <div className="err-box err-box--err">
          <p className="err-modal__reason" data-testid="corrupt-file-message">
            {message}
          </p>
        </div>
        <div className="err-box err-box--safe">
          <p className="err-modal__safe">Your current project was not changed.</p>
        </div>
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
