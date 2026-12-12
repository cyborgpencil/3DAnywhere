import { useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { UiIcon, useDialogAutoFocus } from '@3da/ui';
import { DeleteProjectDialog } from './DeleteProjectDialog';
import { NewProjectDialog } from './NewProjectDialog';
import { ProjectCard, type ProjectCardData } from './ProjectCard';
import { isProjectDeletable } from './projectScreenFormat';
import './projectScreen.css';

export type ProjectScreenProps = {
  readonly projects: readonly ProjectCardData[];
  readonly loading: boolean;
  /** Name of the open project, shown on the Back button. */
  readonly currentName: string;
  readonly defaultNewName: string;
  readonly busy: boolean;
  readonly errorMessage: string | null;
  readonly now: number;
  readonly onOpen: (id: string) => void;
  readonly onCreate: (name: string) => void;
  readonly onDelete?: ((id: string) => Promise<boolean>) | undefined;
  readonly onClose: () => void;
};

function ProjectEmptyState(props: { readonly onNew: () => void }): ReactElement {
  return (
    <div className="proj-empty" data-testid="project-empty-state">
      <span className="proj-empty__icon" aria-hidden="true">
        <UiIcon name="folder" size={28} />
      </span>
      <h2 className="proj-empty__title">No saved projects</h2>
      <p className="proj-empty__body">
        Your workspace is ready with a fresh Untitled project, or create a named project.
      </p>
      <button
        type="button"
        className="proj-btn proj-btn--primary"
        data-testid="project-empty-new"
        onClick={props.onNew}
      >
        <UiIcon name="plus" size={16} />
        New project
      </button>
    </div>
  );
}

function NewProjectTile(props: { readonly onClick: () => void }): ReactElement {
  return (
    <li className="proj-grid__cell">
      <button
        type="button"
        className="proj-card proj-card--new"
        data-testid="project-new-tile"
        data-tooltip="New project"
        onClick={props.onClick}
      >
        <span className="proj-card__plus">
          <UiIcon name="plus" size={20} />
        </span>
        <span>New project</span>
      </button>
    </li>
  );
}

function ProjectScreenHeader(props: {
  readonly currentName: string;
  readonly onClose: () => void;
  readonly onNew: () => void;
}): ReactElement {
  return (
    <header className="proj-hd">
      <button
        type="button"
        className="proj-back"
        data-testid="project-screen-back"
        data-tooltip="Back to the open project (Esc)"
        onClick={props.onClose}
      >
        <UiIcon name="chevl" size={16} />
        <span className="proj-back__label">
          Back<span className="proj-back__name"> · {props.currentName}</span>
        </span>
      </button>
      <h1 className="proj-hd__title">Projects</h1>
      <span className="proj-hd__spacer" />
      <button
        type="button"
        className="proj-btn proj-btn--primary proj-hd__new"
        data-testid="project-new"
        data-tooltip="New project"
        onClick={props.onNew}
      >
        <UiIcon name="plus" size={16} />
        New project
      </button>
    </header>
  );
}

function ProjectGrid(props: {
  readonly projects: readonly ProjectCardData[];
  readonly loading: boolean;
  readonly now: number;
  readonly busy: boolean;
  readonly canDelete: boolean;
  readonly onOpen: (id: string) => void;
  readonly onRequestDelete: (project: ProjectCardData) => void;
  readonly onNew: () => void;
}): ReactElement {
  if (!props.loading && props.projects.length === 0) {
    return <ProjectEmptyState onNew={props.onNew} />;
  }
  return (
    <ul className="proj-grid" data-testid="project-grid" aria-busy={props.loading}>
      {props.projects.map((project) => (
        <ProjectCard
          key={project.id}
          project={project}
          now={props.now}
          busy={props.busy}
          onOpen={props.onOpen}
          onRequestDelete={props.canDelete ? props.onRequestDelete : undefined}
        />
      ))}
      <NewProjectTile onClick={props.onNew} />
    </ul>
  );
}

function ProjectDialogs(props: {
  readonly creating: boolean;
  readonly pendingDelete: ProjectCardData | null;
  readonly defaultNewName: string;
  readonly busy: boolean;
  readonly errorMessage: string | null;
  readonly onCreate: (name: string) => void;
  readonly onConfirmDelete: () => void;
  readonly onCancelCreate: () => void;
  readonly onCancelDelete: () => void;
}): ReactElement {
  return (
    <>
      {props.creating ? (
        <NewProjectDialog
          defaultName={props.defaultNewName}
          busy={props.busy}
          errorMessage={props.errorMessage}
          onCreate={props.onCreate}
          onCancel={props.onCancelCreate}
        />
      ) : null}
      {props.pendingDelete ? (
        <DeleteProjectDialog
          project={props.pendingDelete}
          busy={props.busy}
          errorMessage={props.errorMessage}
          onConfirm={props.onConfirmDelete}
          onCancel={props.onCancelDelete}
        />
      ) : null}
    </>
  );
}

/**
 * Full-screen Project Screen: every stored project with its thumbnail, name, location and last
 * edited time. Tap a card to open it, or create a new named project. On the inner screen each
 * grid column sits wholly in one half of the fold.
 */
export function ProjectScreen(props: ProjectScreenProps): ReactElement {
  const rootRef = useRef<HTMLElement>(null);
  const [creating, setCreating] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<ProjectCardData | null>(null);
  useDialogAutoFocus(rootRef, { trapFocus: !creating && !pendingDelete });

  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    event.stopPropagation();
    if (event.key === 'Escape' && !creating && !pendingDelete) {
      event.preventDefault();
      props.onClose();
    }
  };
  const requestDelete = (project: ProjectCardData): void => {
    if (!isProjectDeletable(project) || props.busy) return;
    setPendingDelete(project);
  };
  const confirmDelete = (): void => {
    if (!pendingDelete || !props.onDelete || props.busy) return;
    void props.onDelete(pendingDelete.id).then((result) => {
      if (result) {
        setPendingDelete(null);
        rootRef.current?.focus({ preventScroll: true });
      }
    });
  };
  const openCreate = (): void => {
    setCreating(true);
  };

  return (
    <section
      ref={rootRef}
      tabIndex={-1}
      className="proj-screen"
      role="dialog"
      aria-modal="true"
      aria-label="Projects"
      data-testid="project-screen"
      onKeyDown={onKeyDown}
    >
      <ProjectScreenHeader
        currentName={props.currentName}
        onClose={props.onClose}
        onNew={openCreate}
      />
      {props.errorMessage && !creating && !pendingDelete ? (
        <p className="proj-error" role="alert" data-testid="project-screen-error">
          {props.errorMessage}
        </p>
      ) : null}
      <ProjectGrid
        projects={props.projects}
        loading={props.loading}
        now={props.now}
        busy={props.busy}
        canDelete={Boolean(props.onDelete)}
        onOpen={props.onOpen}
        onRequestDelete={requestDelete}
        onNew={openCreate}
      />
      <footer className="proj-foot">Stored on this device. Export .3da to keep a copy.</footer>
      <ProjectDialogs
        creating={creating}
        pendingDelete={pendingDelete}
        defaultNewName={props.defaultNewName}
        busy={props.busy}
        errorMessage={props.errorMessage}
        onCreate={props.onCreate}
        onConfirmDelete={confirmDelete}
        onCancelCreate={() => {
          setCreating(false);
          rootRef.current?.focus({ preventScroll: true });
        }}
        onCancelDelete={() => {
          setPendingDelete(null);
          rootRef.current?.focus({ preventScroll: true });
        }}
      />
    </section>
  );
}
