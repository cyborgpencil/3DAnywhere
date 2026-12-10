import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type SyntheticEvent,
} from 'react';
import { MAX_PROJECT_NAME_LENGTH, normalizeProjectName } from './projectScreenFormat';

export type NewProjectDialogProps = {
  readonly defaultName: string;
  readonly busy: boolean;
  readonly errorMessage: string | null;
  readonly onCreate: (name: string) => void;
  readonly onCancel: () => void;
};

/** Name-then-create dialog. On the inner screen it sits wholly in the left half of the fold. */
export function NewProjectDialog(props: NewProjectDialogProps): ReactElement {
  const [name, setName] = useState(props.defaultName);
  const inputRef = useRef<HTMLInputElement>(null);
  const normalized = normalizeProjectName(name);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const submit = (event: SyntheticEvent): void => {
    event.preventDefault();
    if (normalized !== null && !props.busy) props.onCreate(normalized);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      props.onCancel();
    }
  };

  return (
    <div className="proj-dlg-layer" data-testid="new-project-layer">
      <form
        className="proj-dlg"
        role="dialog"
        aria-modal="true"
        aria-label="New project"
        data-testid="new-project-dialog"
        onSubmit={submit}
        onKeyDown={onKeyDown}
      >
        <h2 className="proj-dlg__title">New project</h2>
        <label className="proj-dlg__field">
          <span className="proj-dlg__label">Project name</span>
          <input
            ref={inputRef}
            className="proj-dlg__input"
            data-testid="new-project-name"
            type="text"
            value={name}
            maxLength={MAX_PROJECT_NAME_LENGTH}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => {
              setName(e.target.value);
            }}
          />
        </label>
        <p className="proj-dlg__hint">
          Saved to Browser storage / projects. Opens as a blank Sketch project. Enter creates, Esc
          cancels.
        </p>
        {props.errorMessage ? (
          <p className="proj-dlg__error" role="alert" data-testid="new-project-error">
            {props.errorMessage}
          </p>
        ) : null}
        <div className="proj-dlg__acts">
          <button
            type="button"
            className="proj-btn"
            data-testid="new-project-cancel"
            data-tooltip="Cancel (Esc)"
            onClick={props.onCancel}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="proj-btn proj-btn--primary"
            data-testid="new-project-create"
            data-tooltip={normalized === null ? 'Enter a project name' : 'Create (Enter)'}
            disabled={normalized === null || props.busy}
          >
            Create
          </button>
        </div>
      </form>
    </div>
  );
}
