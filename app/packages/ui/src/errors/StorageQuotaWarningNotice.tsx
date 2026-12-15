import type { ReactElement } from 'react';
import './StorageQuotaWarningNotice.css';

export type StorageQuotaWarningNoticeProps = {
  readonly visible: boolean;
  readonly percentUsed: number;
  readonly usageSummary: string;
  readonly critical?: boolean | undefined;
  readonly onExportProject?: (() => void) | undefined;
  readonly onManageSnapshots?: (() => void) | undefined;
  readonly onDismiss: () => void;
};

/** Non-blocking warning shown when browser storage usage reaches or passes 80%. */
export function StorageQuotaWarningNotice(
  props: StorageQuotaWarningNoticeProps,
): ReactElement | null {
  if (!props.visible) {
    return null;
  }
  return (
    <aside
      className="storage-quota-notice"
      role="status"
      aria-live="polite"
      aria-label={`Browser storage ${String(props.percentUsed)} percent full`}
      data-testid="storage-quota-warning"
      data-percent={props.percentUsed}
      data-critical={props.critical ? 'true' : 'false'}
    >
      <div className="storage-quota-notice__row">
        <div className="storage-quota-notice__text">
          <strong className="storage-quota-notice__title" data-testid="storage-quota-warning-title">
            Storage {props.percentUsed}% full
          </strong>
          <span className="storage-quota-notice__detail" data-testid="storage-quota-warning-detail">
            {props.usageSummary} · Export a .3da backup or trim snapshots.
          </span>
        </div>
        <div className="storage-quota-notice__actions">
          {props.onExportProject ? (
            <button
              type="button"
              className="storage-quota-notice__btn storage-quota-notice__btn--primary"
              data-testid="storage-quota-warning-export"
              data-tooltip="Download a .3da backup file now"
              onClick={props.onExportProject}
            >
              Export .3da
            </button>
          ) : null}
          {props.onManageSnapshots ? (
            <button
              type="button"
              className="storage-quota-notice__btn"
              data-testid="storage-quota-warning-snapshots"
              data-tooltip="Open Files to manage saved snapshots"
              onClick={props.onManageSnapshots}
            >
              Snapshots
            </button>
          ) : null}
          <button
            type="button"
            className="storage-quota-notice__dismiss"
            data-testid="storage-quota-warning-dismiss"
            aria-label="Dismiss storage warning"
            data-tooltip="Dismiss storage warning (Esc)"
            onClick={props.onDismiss}
          >
            ×
          </button>
        </div>
      </div>
    </aside>
  );
}
