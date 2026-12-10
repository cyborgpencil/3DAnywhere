import { useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { UiIcon, useDialogAutoFocus } from '@3da/ui';
import { NewProjectDialog } from './NewProjectDialog';
import { ProjectCard, type ProjectCardData } from './ProjectCard';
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
  readonly onClose: () => void;
};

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

/**
 * Full-screen Project Screen: every stored project with its thumbnail, name, location and last
 * edited time. Tap a card to open it, or create a new named project. On the inner screen each
 * grid column sits wholly in one half of the fold.
 */
export function ProjectScreen(props: ProjectScreenProps): ReactElement {
  const rootRef = useRef<HTMLElement>(null);
  const [creating, setCreating] = useState(false);
  useDialogAutoFocus(rootRef, { trapFocus: true });

  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    // Keys stay inside the overlay: the canvas shortcuts behind it must not fire.
    event.stopPropagation();
    if (event.key === 'Escape' && !creating) {
      event.preventDefault();
      props.onClose();
    }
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
        onNew={() => {
          setCreating(true);
        }}
      />
      {props.errorMessage && !creating ? (
        <p className="proj-error" role="alert" data-testid="project-screen-error">
          {props.errorMessage}
        </p>
      ) : null}
      <ul className="proj-grid" data-testid="project-grid" aria-busy={props.loading}>
        {props.projects.map((project) => (
          <ProjectCard key={project.id} project={project} now={props.now} onOpen={props.onOpen} />
        ))}
        <NewProjectTile
          onClick={() => {
            setCreating(true);
          }}
        />
      </ul>
      <footer className="proj-foot">Stored on this device. Export .3da to keep a copy.</footer>
      {creating ? (
        <NewProjectDialog
          defaultName={props.defaultNewName}
          busy={props.busy}
          errorMessage={props.errorMessage}
          onCreate={props.onCreate}
          onCancel={() => {
            setCreating(false);
            // The dialog's input is about to unmount: keep focus (and Esc) inside the screen.
            rootRef.current?.focus({ preventScroll: true });
          }}
        />
      ) : null}
    </section>
  );
}
