import { useRef, type ReactElement } from 'react';
import { useDialogAutoFocus } from '../popups/dialogHooks';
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
  const dialogRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useDialogAutoFocus(dialogRef, {
    active: props.visible,
    initialFocusRef: inputRef,
    trapFocus: true,
    onEscape: props.onCancel,
  });
  if (!props.visible) {
    return null;
  }
  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      className="confirm-dialog"
      role="dialog"
      aria-modal="true"
      aria-label="Rename project"
      data-testid="file-rename-dialog"
    >
      <h2 className="confirm-dialog__title">Rename project</h2>
      <input
        ref={inputRef}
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
  const dialogRef = useRef<HTMLElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useDialogAutoFocus(dialogRef, {
    active: props.visible,
    initialFocusRef: cancelRef,
    trapFocus: true,
    onEscape: props.onCancel,
  });
  if (!props.visible) {
    return null;
  }
  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      className="confirm-dialog"
      role="alertdialog"
      aria-modal="true"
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
          ref={cancelRef}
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
