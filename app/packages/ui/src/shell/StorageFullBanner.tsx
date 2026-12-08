import type { ReactElement } from 'react';

export type StorageFullBannerProps = {
  readonly visible: boolean;
  readonly message: string;
  readonly onExportProject?: (() => void) | undefined;
  readonly onManageSnapshots?: (() => void) | undefined;
  readonly onDiagnostics?: (() => void) | undefined;
  readonly onDismiss: () => void;
};

/** Storage-full warning banner (err-03) offering .3da backup export and snapshot management. */
export function StorageFullBanner({
  visible,
  message,
  onExportProject,
  onManageSnapshots,
  onDiagnostics,
  onDismiss,
}: StorageFullBannerProps): ReactElement | null {
  if (!visible) {
    return null;
  }

  return (
    <section
      className="shell-prompt shell-prompt--warning"
      role="alert"
      aria-label="Storage full"
      data-testid="storage-full-banner"
    >
      <h2 className="shell-prompt__title">Storage full</h2>
      <p className="shell-prompt__error">{message}</p>
      <div className="shell-prompt__actions">
        {onExportProject ? (
          <button
            type="button"
            className="shell-prompt__btn shell-prompt__btn--primary"
            onClick={onExportProject}
            data-testid="storage-full-export"
          >
            Export .3da now
          </button>
        ) : null}
        {onManageSnapshots ? (
          <button
            type="button"
            className="shell-prompt__btn"
            onClick={onManageSnapshots}
            data-testid="storage-full-snapshots"
          >
            Manage snapshots…
          </button>
        ) : null}
        {onDiagnostics ? (
          <button
            type="button"
            className="shell-prompt__btn"
            onClick={onDiagnostics}
            data-testid="storage-full-diagnostics"
          >
            Diagnostics…
          </button>
        ) : null}
        <button
          type="button"
          className="shell-prompt__btn"
          onClick={onDismiss}
          data-testid="storage-full-dismiss"
        >
          Dismiss
        </button>
      </div>
    </section>
  );
}
