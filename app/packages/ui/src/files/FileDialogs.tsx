import type { ReactElement } from 'react';
import '../popups/popups.css';

export type RenameProjectDialogProps = {
  readonly visible: boolean;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

/** Prompt used to rename the open project. */
export function RenameProjectDialog(props: RenameProjectDialogProps): ReactElement | null {
  if (!props.visible) {
    return null;
  }
  return (
    <section
      className="confirm-dialog"
      role="dialog"
      aria-label="Rename project"
      data-testid="file-rename-dialog"
    >
      <h2 className="confirm-dialog__title">Rename project</h2>
      <input
        data-testid="file-rename-input"
        value={props.value}
        onChange={(event) => {
          props.onChange(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            props.onApply();
          }
        }}
      />
      <div className="confirm-dialog__actions">
        <button
          type="button"
          className="confirm-dialog__btn confirm-dialog__btn--apply"
          data-testid="file-rename-apply"
          onClick={props.onApply}
        >
          Rename
        </button>
        <button
          type="button"
          className="confirm-dialog__btn"
          data-testid="file-rename-cancel"
          onClick={props.onCancel}
        >
          Cancel
        </button>
      </div>
    </section>
  );
}

export type ConfirmFileDialogProps = {
  readonly visible: boolean;
  readonly testId: string;
  readonly title: string;
  readonly body: string;
  readonly confirmLabel: string;
  readonly confirmTestId: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
};

/** Shared confirm prompt for delete-project and restore-snapshot. */
export function ConfirmFileDialog(props: ConfirmFileDialogProps): ReactElement | null {
  if (!props.visible) {
    return null;
  }
  return (
    <section
      className="confirm-dialog"
      role="alertdialog"
      aria-label={props.title}
      data-testid={props.testId}
    >
      <h2 className="confirm-dialog__title">{props.title}</h2>
      <p className="confirm-dialog__body">{props.body}</p>
      <div className="confirm-dialog__actions">
        <button
          type="button"
          className="confirm-dialog__btn confirm-dialog__btn--danger"
          data-testid={props.confirmTestId}
          onClick={props.onConfirm}
        >
          {props.confirmLabel}
        </button>
        <button
          type="button"
          className="confirm-dialog__btn"
          data-testid={`${props.testId}-cancel`}
          onClick={props.onCancel}
        >
          Cancel
        </button>
      </div>
    </section>
  );
}
