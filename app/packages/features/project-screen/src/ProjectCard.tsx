import type { ReactElement } from 'react';
import { UiIcon } from '@3da/ui';
import {
  formatEditedLabel,
  formatProjectLocation,
  isProjectDeletable,
} from './projectScreenFormat';

export type ProjectCardData = {
  readonly id: string;
  readonly name: string;
  /** The storage path shown to the user, e.g. "Browser storage/projects/<id>/". */
  readonly location: string;
  readonly updatedAt: number;
  /** An object URL or data URL of the thumbnail, or null for the placeholder. */
  readonly thumbnailUrl: string | null;
  readonly isCurrent: boolean;
  /** Built-in sample/starter projects cannot be deleted. */
  readonly isSample?: boolean | undefined;
  readonly deletable?: boolean | undefined;
};

function PlaceholderThumb(): ReactElement {
  return (
    <svg
      className="proj-card__ph"
      viewBox="0 0 64 64"
      aria-hidden="true"
      data-testid="project-thumb-placeholder"
    >
      <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
        <path d="M32 12 L50 22 L32 32 L14 22 Z" />
        <path d="M14 22 L32 32 L32 52 L14 42 Z" />
        <path d="M32 32 L50 22 L50 42 L32 52 Z" />
      </g>
    </svg>
  );
}

/** One project: thumbnail, name, location and last edited time. The whole card opens it. */
export function ProjectCard(props: {
  readonly project: ProjectCardData;
  readonly now: number;
  readonly busy?: boolean | undefined;
  readonly onOpen: (id: string) => void;
  readonly onRequestDelete?: ((project: ProjectCardData) => void) | undefined;
}): ReactElement {
  const { project } = props;
  const location = formatProjectLocation(project.location);
  const canDelete = Boolean(props.onRequestDelete) && isProjectDeletable(project);
  return (
    <li className="proj-grid__cell">
      <button
        type="button"
        className={`proj-card${project.isCurrent ? ' proj-card--current' : ''}`}
        data-testid={`project-card-${project.id}`}
        data-current={project.isCurrent ? 'true' : 'false'}
        data-tooltip={project.isCurrent ? `${project.name} is open` : `Open ${project.name}`}
        aria-label={`${project.name}${project.isCurrent ? ' (open now)' : ''}`}
        onClick={() => {
          props.onOpen(project.id);
        }}
      >
        <span className="proj-card__thumb">
          {project.thumbnailUrl ? (
            <img
              className="proj-card__img"
              src={project.thumbnailUrl}
              alt=""
              draggable={false}
              data-testid={`project-thumb-${project.id}`}
            />
          ) : (
            <PlaceholderThumb />
          )}
          {project.isCurrent ? (
            <span className="proj-card__badge">Open now</span>
          ) : project.isSample ? (
            <span className="proj-card__badge proj-card__badge--sample">Sample</span>
          ) : null}
        </span>
        <span className="proj-card__info">
          <span className="proj-card__name" data-testid={`project-name-${project.id}`}>
            {project.name}
          </span>
          <span
            className="proj-card__loc"
            data-testid={`project-location-${project.id}`}
            title={location}
          >
            {location}
          </span>
          <span className="proj-card__when">
            Edited {formatEditedLabel(project.updatedAt, props.now)}
          </span>
        </span>
      </button>
      {canDelete ? (
        <button
          type="button"
          className="proj-card__delete"
          data-testid={`project-delete-${project.id}`}
          data-tooltip={`Delete ${project.name}`}
          aria-label={`Delete ${project.name}`}
          disabled={props.busy}
          onClick={() => {
            props.onRequestDelete?.(project);
          }}
        >
          <UiIcon name="trash" size={16} />
        </button>
      ) : null}
    </li>
  );
}
