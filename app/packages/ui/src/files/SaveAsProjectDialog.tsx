import { useEffect, useRef, type ReactElement } from 'react';
import type { NodeId } from '@3da/core';
import { useDialogAutoFocus } from '../popups/dialogHooks';
import type { FileMenuProject } from '../popups/fileMenuTypes';
import '../popups/popups.css';

export type SaveAsProjectDialogProps = {
  readonly visible: boolean;
  readonly title?: string | undefined;
  readonly value: string;
  readonly existingProjects: readonly FileMenuProject[];
  readonly currentProjectId?: NodeId | undefined;
  readonly onChange: (value: string) => void;
  readonly onSave: () => void;
  readonly onSelectExisting: (project: FileMenuProject) => void;
  readonly onCancel: () => void;
};

function ExistingProjectsList({
  projects,
  currentProjectId,
  onSelectExisting,
}: {
  readonly projects: readonly FileMenuProject[];
  readonly currentProjectId?: NodeId | undefined;
  readonly onSelectExisting: (project: FileMenuProject) => void;
}): ReactElement | null {
  if (projects.length === 0) {
    return null;
  }
  return (
    <>
      <div className="saveas__existing-hd" data-testid="file-save-as-existing-label">
        Existing projects — click to overwrite
      </div>
      <div className="saveas__list" role="list" data-testid="file-save-as-list">
        {projects.map((project) => (
          <button
            key={project.id}
            type="button"
            className="saveas__row"
            data-testid={`file-save-as-item-${project.id}`}
            data-tooltip={`Overwrite "${project.name}" with the current project`}
            onClick={() => {
              onSelectExisting(project);
            }}
          >
            <span className="saveas__row-name">{project.name}</span>
            {project.id === currentProjectId ? (
              <span className="saveas__badge">Open now</span>
            ) : null}
            <span className="saveas__tag">Overwrite</span>
          </button>
        ))}
      </div>
    </>
  );
}

/** Save As dialog: enter a new project name or pick an existing project to overwrite. */
export function SaveAsProjectDialog(props: SaveAsProjectDialogProps): ReactElement | null {
  const dialogRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useDialogAutoFocus(dialogRef, {
    active: props.visible,
    initialFocusRef: inputRef,
    trapFocus: true,
    onEscape: props.onCancel,
  });
  useEffect(() => {
    if (props.visible) {
      inputRef.current?.select();
    }
  }, [props.visible]);
  if (!props.visible) {
    return null;
  }
  const title = props.title ?? 'Save As';
  const canSave = props.value.trim().length > 0;
  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      className="confirm-dialog saveas-dialog"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid="file-save-as-dialog"
    >
      <h2 className="confirm-dialog__title">{title}</h2>
      <input
        ref={inputRef}
        className="saveas__input"
        data-testid="file-save-as-input"
        aria-label="Project name"
        placeholder="Project name"
        maxLength={80}
        value={props.value}
        onChange={(event) => {
          props.onChange(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && canSave) {
            event.preventDefault();
            props.onSave();
          }
        }}
      />
      <ExistingProjectsList
        projects={props.existingProjects}
        currentProjectId={props.currentProjectId}
        onSelectExisting={props.onSelectExisting}
      />
      <div className="confirm-dialog__actions">
        <button
          type="button"
          className="confirm-dialog__btn confirm-dialog__btn--apply"
          data-testid="file-save-as-apply"
          disabled={!canSave}
          onClick={props.onSave}
        >
          Save
        </button>
        <button
          type="button"
          className="confirm-dialog__btn"
          data-testid="file-save-as-cancel"
          onClick={props.onCancel}
        >
          Cancel
        </button>
      </div>
    </section>
  );
}
