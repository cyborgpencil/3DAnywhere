import { useRef, type ReactElement, type RefObject } from 'react';
import { useDialogAutoFocus } from '../popups/dialogHooks';

export type StorageFullBannerProps = {
  readonly visible: boolean;
  readonly message: string;
  readonly onExportProject?: (() => void) | undefined;
  readonly onManageSnapshots?: (() => void) | undefined;
  readonly onDiagnostics?: (() => void) | undefined;
  readonly onDismiss: () => void;
};

function StorageFullActions({
  exportRef,
  onExportProject,
  onManageSnapshots,
  onDiagnostics,
  onDismiss,
}: Omit<StorageFullBannerProps, 'visible' | 'message'> & {
  readonly exportRef: RefObject<HTMLButtonElement | null>;
}): ReactElement {
  return (
    <div className="storage-full-modal__actions">
      <button
        type="button"
        className="storage-full-modal__btn"
        data-tooltip="Dismiss storage warning (Esc)"
        onClick={onDismiss}
        data-testid="storage-full-dismiss"
      >
        Dismiss
      </button>
      {onDiagnostics ? (
        <button
          type="button"
          className="storage-full-modal__btn"
          data-tooltip="Open local diagnostics log"
          onClick={onDiagnostics}
          data-testid="storage-full-diagnostics"
        >
          Diagnostics…
        </button>
      ) : null}
      {onManageSnapshots ? (
        <button
          type="button"
          className="storage-full-modal__btn"
          data-tooltip="Open Settings to restore or clear snapshots"
          onClick={onManageSnapshots}
          data-testid="storage-full-snapshots"
        >
          Manage snapshots…
        </button>
      ) : null}
      {onExportProject ? (
        <button
          ref={exportRef}
          type="button"
          className="storage-full-modal__btn storage-full-modal__btn--primary"
          data-tooltip="Download a .3da backup file now"
          onClick={onExportProject}
          data-testid="storage-full-export"
        >
          Export .3da now
        </button>
      ) : null}
    </div>
  );
}

/** Storage-full recovery modal (err-03) offering .3da backup export and snapshot management. */
export function StorageFullBanner({
  visible,
  message,
  onExportProject,
  onManageSnapshots,
  onDiagnostics,
  onDismiss,
}: StorageFullBannerProps): ReactElement | null {
  const dialogRef = useRef<HTMLElement>(null);
  const exportRef = useRef<HTMLButtonElement>(null);
  useDialogAutoFocus(dialogRef, {
    active: visible,
    initialFocusRef: exportRef,
    trapFocus: true,
    onEscape: onDismiss,
  });
  if (!visible) {
    return null;
  }

  return (
    <div className="storage-full-backdrop">
      <section
        ref={dialogRef}
        tabIndex={-1}
        className="storage-full-modal"
        role="alertdialog"
        aria-modal="true"
        aria-label="Browser storage is full"
        data-testid="storage-full-banner"
      >
        <div className="storage-full-modal__hd">
          <h2 className="storage-full-modal__title">⚠ Browser storage is full</h2>
          <span className="storage-full-modal__tag">Autosave paused</span>
        </div>
        <div className="storage-full-modal__box storage-full-modal__box--warn">
          <p className="storage-full-modal__msg">{message}</p>
        </div>
        <div className="storage-full-modal__box storage-full-modal__box--safe">
          <p className="storage-full-modal__safe">
            <strong>Your open model in memory is intact.</strong> Export a <strong>.3da</strong>{' '}
            file now so nothing is lost, or remove older snapshots to free space.
          </p>
        </div>
        <StorageFullActions
          exportRef={exportRef}
          onExportProject={onExportProject}
          onManageSnapshots={onManageSnapshots}
          onDiagnostics={onDiagnostics}
          onDismiss={onDismiss}
        />
      </section>
    </div>
  );
}
