import { useRef, type KeyboardEvent, type ReactElement } from 'react';
import { useDialogAutoFocus } from '@3da/ui';
import type { ProjectCardData } from './ProjectCard';

export type DeleteProjectDialogProps = {
  readonly project: ProjectCardData;
  readonly busy: boolean;
  readonly errorMessage: string | null;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
};

/**
 * Confirmation prompt naming the project to be permanently deleted.
 * On the inner screen it sits wholly in the left half of the fold.
 */
export function DeleteProjectDialog(props: DeleteProjectDialogProps): ReactElement {
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useDialogAutoFocus(dialogRef, { trapFocus: true, initialFocusRef: cancelRef });

  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (!props.busy) props.onCancel();
    }
  };

  return (
    <div
      className="proj-dlg-layer"
      data-testid="delete-project-layer"
      onClick={(event) => {
        if (event.target === event.currentTarget && !props.busy) {
          props.onCancel();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="proj-dlg"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-project-title"
        aria-describedby="delete-project-message"
        data-testid="delete-project-dialog"
        onKeyDown={onKeyDown}
      >
        <h2 id="delete-project-title" className="proj-dlg__title">
          Delete project?
        </h2>
        <p
          id="delete-project-message"
          className="proj-dlg__body"
          data-testid="delete-project-message"
        >
          Permanently delete &ldquo;{props.project.name}&rdquo; from this device?
        </p>
        <p className="proj-dlg__hint">
          {props.project.isCurrent
            ? 'This is the open project. Deleting it switches to your next most recent project, or a fresh Untitled project if none remain.'
            : 'This cannot be undone. Export a .3da file first to keep a copy.'}
        </p>
        {props.errorMessage ? (
          <p className="proj-dlg__error" role="alert" data-testid="delete-project-error">
            {props.errorMessage}
          </p>
        ) : null}
        <div className="proj-dlg__acts">
          <button
            ref={cancelRef}
            type="button"
            className="proj-btn"
            data-testid="delete-project-cancel"
            data-tooltip="Cancel (Esc)"
            disabled={props.busy}
            onClick={props.onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className="proj-btn proj-btn--danger"
            data-testid="delete-project-confirm"
            data-tooltip="Delete permanently"
            disabled={props.busy}
            onClick={props.onConfirm}
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}
