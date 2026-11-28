import type { ReactElement } from 'react';

export type StorageFullBannerProps = {
  readonly visible: boolean;
  readonly message: string;
  readonly onDismiss: () => void;
};

/** Minimal storage-full warning stub until full error banners and export flow are built. */
export function StorageFullBanner({
  visible,
  message,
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
