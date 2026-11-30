import type { NodeId } from '@3da/core';
import type { ReactElement } from 'react';

export type FileMenuProject = {
  readonly id: NodeId;
  readonly name: string;
};

export type FileMenuSnapshot = {
  readonly id: string;
  readonly label: string;
};

export type FileActionsMenuProps = {
  readonly projectName?: string | undefined;
  readonly appVersion?: string | undefined;
  readonly recentProjects?: readonly FileMenuProject[] | undefined;
  readonly snapshots?: readonly FileMenuSnapshot[] | undefined;
  readonly onNewProject?: (() => void) | undefined;
  readonly onOpenImport?: (() => void) | undefined;
  readonly onExportProject?: (() => void) | undefined;
  readonly onShareProject?: (() => void) | undefined;
  readonly onExportStl?: (() => void) | undefined;
  readonly onExport3mf?: (() => void) | undefined;
  readonly onExportStep?: (() => void) | undefined;
  readonly onRenameProject?: (() => void) | undefined;
  readonly onDuplicateProject?: (() => void) | undefined;
  readonly onDeleteProject?: (() => void) | undefined;
  readonly onOpenRecent?: ((id: NodeId) => void) | undefined;
  readonly onRestoreSnapshot?: ((id: string) => void) | undefined;
  readonly onAbout?: (() => void) | undefined;
};

export function MenuActionItem(props: {
  readonly testId: string;
  readonly label: string;
  readonly tag?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly onClick?: (() => void) | undefined;
}): ReactElement {
  return (
    <button
      type="button"
      role="menuitem"
      className="morem__item"
      data-testid={props.testId}
      disabled={props.disabled ?? props.onClick === undefined}
      onClick={props.onClick}
    >
      <span>{props.label}</span>
      {props.tag ? <span className="morem__tag">{props.tag}</span> : null}
    </button>
  );
}
