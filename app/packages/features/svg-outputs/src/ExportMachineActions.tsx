import type { ReactElement } from 'react';
import { DialogActionButtons, UiIcon, hasFileShareSupport } from '@3da/ui';

function TipWrap(props: {
  readonly disabled: boolean;
  readonly tip: string;
  readonly children: ReactElement;
}): ReactElement {
  if (!props.disabled) return props.children;
  return (
    <span className="btn-tip-slot" data-tooltip={props.tip}>
      {props.children}
    </span>
  );
}

/** Action button row for CNC Router export dialog with optional Share… button. */
export function CncDialogActionButtons(props: {
  readonly simulateDisabled: boolean;
  readonly exportDisabled: boolean;
  readonly onCancel: () => void;
  readonly onSimulate?: (() => void) | undefined;
  readonly onShare?: (() => void) | undefined;
  readonly shareDisabled?: boolean | undefined;
  readonly shareTooltip?: string | undefined;
  readonly onExport: () => void;
}): ReactElement {
  const { simulateDisabled, exportDisabled, onCancel, onSimulate, onShare, onExport } = props;
  const disabledTip = 'Enable at least one layer with exportable geometry';
  return (
    <div className="dlg-btns">
      <button
        type="button"
        className="dlg-btn dlg-btn--no"
        data-tooltip="Cancel (Esc)"
        onClick={onCancel}
        data-testid="machine-export-cancel"
      >
        <UiIcon name="x" size={14} strokeWidth={2.5} />
        <span>Cancel</span>
      </button>
      <TipWrap disabled={simulateDisabled} tip={disabledTip}>
        <button
          type="button"
          className="dlg-btn dlg-btn--no"
          data-tooltip={simulateDisabled ? undefined : '2.5D simulation'}
          disabled={simulateDisabled}
          aria-disabled={simulateDisabled}
          onClick={onSimulate}
          data-testid="machine-simulate"
        >
          <span>▶ Simulate</span>
        </button>
      </TipWrap>
      {onShare ? (
        <button
          type="button"
          className="dlg-btn dlg-btn--share"
          data-tooltip={props.shareTooltip ?? 'Share via native share sheet'}
          disabled={props.shareDisabled}
          onClick={onShare}
          data-testid="machine-export-share"
        >
          <span>Share…</span>
        </button>
      ) : null}
      <TipWrap disabled={exportDisabled} tip={disabledTip}>
        <button
          type="button"
          className={`dlg-btn dlg-btn--ok${!exportDisabled ? ' dlg-btn--ok-glow' : ''}`}
          data-tooltip={exportDisabled ? undefined : 'Export (Enter)'}
          disabled={exportDisabled}
          aria-disabled={exportDisabled}
          onClick={onExport}
          data-testid="machine-export-apply"
        >
          <UiIcon name="check" size={14} strokeWidth={2.5} />
          <span>Export</span>
        </button>
      </TipWrap>
    </div>
  );
}

/** Footer actions for Export for machine dialog (Laser, Pen, Knife, and CNC router). */
export function MachineDialogActions(props: {
  readonly isCnc: boolean;
  readonly simulateDisabled: boolean;
  readonly exportDisabled: boolean;
  readonly onCancel: () => void;
  readonly onSimulate?: (() => void) | undefined;
  readonly onShare?: (() => void) | undefined;
  readonly fileShareSupported?: boolean | undefined;
  readonly onExport: () => void;
}): ReactElement {
  const canShareFiles = props.fileShareSupported ?? hasFileShareSupport();
  const shareUnavailable = Boolean(props.onShare) && !canShareFiles;
  const shareTooltip = shareUnavailable
    ? 'File Share unavailable in this browser — use Export to download'
    : 'Share via native share sheet';
  const note = shareUnavailable ? (
    <p
      className="morem__share-note morem__share-note--unsupported"
      data-testid="machine-export-share-note"
    >
      File Share unavailable in this browser — use Export to download.
    </p>
  ) : null;
  if (props.isCnc) {
    return (
      <>
        {note}
        <CncDialogActionButtons
          simulateDisabled={props.simulateDisabled}
          exportDisabled={props.exportDisabled}
          onCancel={props.onCancel}
          onSimulate={props.onSimulate}
          onShare={props.onShare}
          shareDisabled={props.exportDisabled || shareUnavailable}
          shareTooltip={shareTooltip}
          onExport={props.onExport}
        />
      </>
    );
  }
  return (
    <>
      {note}
      <DialogActionButtons
        cancelLabel="Cancel"
        applyLabel="Export"
        cancelTestId="machine-export-cancel"
        applyTestId="machine-export-apply"
        applyDisabled={props.exportDisabled}
        disabledReason="Enable at least one layer with exportable geometry"
        readyGlow
        onCancel={props.onCancel}
        onApply={props.onExport}
      />
      {props.onShare ? (
        <div className="dlg-btns">
          <button
            type="button"
            className="dlg-btn dlg-btn--share"
            data-testid="machine-export-share"
            data-tooltip={shareTooltip}
            disabled={props.exportDisabled || shareUnavailable}
            onClick={props.onShare}
          >
            <span>Share…</span>
          </button>
        </div>
      ) : null}
    </>
  );
}
