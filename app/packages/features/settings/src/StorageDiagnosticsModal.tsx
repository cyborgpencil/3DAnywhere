import { useRef, type ReactElement, type RefObject } from 'react';
import { useDialogAutoFocus } from '@3da/ui';
import { computeUsagePercent, formatBytesHuman, formatLastExportTime } from './storageFormat';
import './settings.css';

export type StorageDiagnosticsModalProps = {
  readonly visible: boolean;
  readonly projectName: string;
  readonly usageBytes: number | null;
  readonly quotaBytes: number | null;
  readonly projectCount: number;
  readonly snapshotCount: number;
  readonly lastExportedAt: number | null;
  readonly logEntryCount: number;
  readonly logMaxEntries: number;
  readonly logByteLength: number;
  readonly logMaxBytes: number;
  readonly statusMessage: string | null;
  readonly onManageSnapshots: () => void;
  readonly onExportLogJson: () => void;
  readonly onOpenDiagnostics: () => void;
  readonly onClose: () => void;
};

function formatQuotaSummary(usageBytes: number | null, quotaBytes: number | null): string {
  if (usageBytes === null || quotaBytes === null || quotaBytes <= 0) {
    return 'Quota unavailable in this browser';
  }
  const freeBytes = Math.max(0, quotaBytes - usageBytes);
  return `${formatBytesHuman(usageBytes)} used · ${formatBytesHuman(freeBytes)} free`;
}

function StorageQuotaCard({
  projectName,
  usageBytes,
  quotaBytes,
  projectCount,
  snapshotCount,
  lastExportedAt,
}: Pick<
  StorageDiagnosticsModalProps,
  'projectName' | 'usageBytes' | 'quotaBytes' | 'projectCount' | 'snapshotCount' | 'lastExportedAt'
>): ReactElement {
  const fillPct = computeUsagePercent(usageBytes, quotaBytes);
  const projectLabel = projectCount === 1 ? 'project' : 'projects';
  const snapshotLabel = snapshotCount === 1 ? 'snapshot' : 'snapshots';
  return (
    <div className="set-kvbox">
      <div className="set-kvrow">
        <span className="set-kvrow__label">Browser storage</span>
        <strong className="set-kvrow__val" data-testid="storage-diag-quota">
          {formatQuotaSummary(usageBytes, quotaBytes)}
        </strong>
      </div>
      <div
        className="set-sbar"
        role="progressbar"
        aria-label="Browser storage usage"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(fillPct)}
        data-testid="storage-diag-bar"
      >
        <div
          className="set-sbar__fill"
          style={{
            width: `${String(fillPct)}%`,
            ...(fillPct > 0 ? { minWidth: '6px' } : {}),
          }}
        />
      </div>
      <div className="set-kvrow">
        <span className="set-kvrow__label">Stored data</span>
        <strong className="set-kvrow__val" data-testid="storage-diag-counts">
          {String(projectCount)} {projectLabel} · {String(snapshotCount)} {snapshotLabel}
        </strong>
      </div>
      <div className="set-kvrow">
        <span className="set-kvrow__label">Last .3da export ({projectName})</span>
        <strong className="set-kvrow__val" data-testid="storage-diag-last-export">
          {formatLastExportTime(lastExportedAt)}
        </strong>
      </div>
    </div>
  );
}

function DiagnosticsSummaryCard({
  logEntryCount,
  logMaxEntries,
  logByteLength,
  logMaxBytes,
  statusMessage,
}: Pick<
  StorageDiagnosticsModalProps,
  'logEntryCount' | 'logMaxEntries' | 'logByteLength' | 'logMaxBytes' | 'statusMessage'
>): ReactElement {
  const sizeKiB = (logByteLength / 1024).toFixed(1);
  const maxKiB = Math.round(logMaxBytes / 1024);
  return (
    <div className="set-kvbox">
      <div className="set-kvrow">
        <span className="set-kvrow__label">Diagnostics log (OPFS)</span>
        <strong className="set-kvrow__val" data-testid="storage-diag-log-stats">
          {String(logEntryCount)} / {String(logMaxEntries)} entries · {sizeKiB} / {String(maxKiB)}{' '}
          KiB cap
        </strong>
      </div>
      <div className="set-note-row">
        <p className="set-note">No telemetry. Logs are scrubbed of file names and local paths.</p>
        {statusMessage ? (
          <span className="set-status" data-testid="storage-diag-status">
            {statusMessage}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function StorageDiagnosticsActions({
  openDiagRef,
  onManageSnapshots,
  onExportLogJson,
  onOpenDiagnostics,
  onClose,
}: Pick<
  StorageDiagnosticsModalProps,
  'onManageSnapshots' | 'onExportLogJson' | 'onOpenDiagnostics' | 'onClose'
> & {
  readonly openDiagRef: RefObject<HTMLButtonElement | null>;
}): ReactElement {
  return (
    <div className="set-actrow">
      <button
        type="button"
        className="set-btn"
        data-testid="storage-diag-close"
        data-tooltip="Close Storage & diagnostics (Esc)"
        onClick={onClose}
      >
        Close
      </button>
      <button
        type="button"
        className="set-btn"
        data-testid="storage-diag-snapshots"
        data-tooltip="Open Settings to restore or inspect snapshots"
        onClick={onManageSnapshots}
      >
        Manage snapshots…
      </button>
      <button
        type="button"
        className="set-btn"
        data-testid="storage-diag-export-json"
        data-tooltip="Download scrubbed local diagnostics log as JSON"
        onClick={onExportLogJson}
      >
        Export log (.json)
      </button>
      <button
        ref={openDiagRef}
        type="button"
        className="set-btn set-btn--primary"
        data-testid="storage-diag-open-diagnostics"
        data-tooltip="Open Diagnostics with canvas-only screenshot"
        onClick={onOpenDiagnostics}
      >
        Open Diagnostics…
      </button>
    </div>
  );
}

/** Local Storage & diagnostics modal (set-02): browser quota, export time, and OPFS log export. */
export function StorageDiagnosticsModal({
  visible,
  projectName,
  usageBytes,
  quotaBytes,
  projectCount,
  snapshotCount,
  lastExportedAt,
  logEntryCount,
  logMaxEntries,
  logByteLength,
  logMaxBytes,
  statusMessage,
  onManageSnapshots,
  onExportLogJson,
  onOpenDiagnostics,
  onClose,
}: StorageDiagnosticsModalProps): ReactElement | null {
  const dialogRef = useRef<HTMLElement>(null);
  const openDiagRef = useRef<HTMLButtonElement>(null);
  useDialogAutoFocus(dialogRef, {
    active: visible,
    initialFocusRef: openDiagRef,
    trapFocus: true,
    onEscape: onClose,
  });
  if (!visible) {
    return null;
  }

  return (
    <div className="set-backdrop">
      <section
        ref={dialogRef}
        tabIndex={-1}
        className="set-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Storage & diagnostics"
        data-testid="storage-diagnostics-modal"
      >
        <div className="set-hd">
          <h2 className="set-hd__title">Storage &amp; diagnostics</h2>
          <span className="set-hd__sub">Device local only</span>
        </div>
        <StorageQuotaCard
          projectName={projectName}
          usageBytes={usageBytes}
          quotaBytes={quotaBytes}
          projectCount={projectCount}
          snapshotCount={snapshotCount}
          lastExportedAt={lastExportedAt}
        />
        <DiagnosticsSummaryCard
          logEntryCount={logEntryCount}
          logMaxEntries={logMaxEntries}
          logByteLength={logByteLength}
          logMaxBytes={logMaxBytes}
          statusMessage={statusMessage}
        />
        <StorageDiagnosticsActions
          openDiagRef={openDiagRef}
          onManageSnapshots={onManageSnapshots}
          onExportLogJson={onExportLogJson}
          onOpenDiagnostics={onOpenDiagnostics}
          onClose={onClose}
        />
      </section>
    </div>
  );
}
