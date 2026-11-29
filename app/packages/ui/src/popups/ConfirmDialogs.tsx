import type { ReactElement } from 'react';
import './popups.css';

export type LeaveToolDialogProps = {
  readonly visible: boolean;
  readonly toolLabel: string;
  readonly onApplyAndLeave: () => void;
  readonly onDiscardAndLeave: () => void;
  readonly onKeepEditing: () => void;
};

/** Apply / Discard prompt when leaving a tool that has unapplied sketch work. */
export function LeaveToolDialog({
  visible,
  toolLabel,
  onApplyAndLeave,
  onDiscardAndLeave,
  onKeepEditing,
}: LeaveToolDialogProps): ReactElement | null {
  if (!visible) {
    return null;
  }

  return (
    <section
      className="confirm-dialog"
      role="alertdialog"
      aria-label={`Leave ${toolLabel}`}
      data-testid="leave-tool-prompt"
    >
      <h2 className="confirm-dialog__title">Unapplied {toolLabel} work</h2>
      <p className="confirm-dialog__body">
        Apply your current {toolLabel} preview to the sketch or discard it before leaving?
      </p>
      <div className="confirm-dialog__actions">
        <button
          type="button"
          className="confirm-dialog__btn confirm-dialog__btn--apply"
          onClick={onApplyAndLeave}
          data-testid="leave-tool-apply"
        >
          Apply
        </button>
        <button
          type="button"
          className="confirm-dialog__btn confirm-dialog__btn--danger"
          onClick={onDiscardAndLeave}
          data-testid="leave-tool-discard"
        >
          Discard
        </button>
        <button
          type="button"
          className="confirm-dialog__btn"
          onClick={onKeepEditing}
          data-testid="leave-tool-keep"
        >
          Keep
        </button>
      </div>
    </section>
  );
}

export type LeaveAppDialogProps = {
  readonly visible: boolean;
  readonly onStay: () => void;
  readonly onConfirmLeave: () => void;
};

/** Back-button confirmation before leaving the app when idle. */
export function LeaveAppDialog({
  visible,
  onStay,
  onConfirmLeave,
}: LeaveAppDialogProps): ReactElement | null {
  if (!visible) {
    return null;
  }

  return (
    <section
      className="confirm-dialog"
      role="alertdialog"
      aria-label="Leave 3DAnywhere"
      data-testid="leave-app-prompt"
    >
      <h2 className="confirm-dialog__title">Leave 3DAnywhere?</h2>
      <p className="confirm-dialog__body">
        Your sketch autosaves locally. Press Back again or tap Leave to exit.
      </p>
      <div className="confirm-dialog__actions">
        <button
          type="button"
          className="confirm-dialog__btn confirm-dialog__btn--apply"
          onClick={onStay}
          data-testid="leave-app-stay"
        >
          Stay
        </button>
        <button
          type="button"
          className="confirm-dialog__btn confirm-dialog__btn--danger"
          onClick={onConfirmLeave}
          data-testid="leave-app-confirm"
        >
          Leave
        </button>
      </div>
    </section>
  );
}
