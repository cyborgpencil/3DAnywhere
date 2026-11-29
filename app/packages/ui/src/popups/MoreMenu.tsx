import type { NodeId } from '@3da/core';
import type { ReactElement } from 'react';
import './popups.css';

export type FileMenuProject = {
  readonly id: NodeId;
  readonly name: string;
};

export type FileMenuSnapshot = {
  readonly id: string;
  readonly label: string;
};

export type MoreMenuProps = {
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
  readonly showSketchDimensions?: boolean | undefined;
  readonly onToggleShowSketchDimensions?: (() => void) | undefined;
};

function MenuItem(props: {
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

/** Project and app menu: new/open/export/share, recent, snapshots, and About. */
export function MoreMenu({ appVersion = '0.0.0', ...props }: MoreMenuProps): ReactElement {
  return (
    <section className="morem" role="menu" aria-label="More options" data-testid="more-menu">
      <div className="morem__hd">PROJECT</div>
      <MenuItem testId="more-new-project" label="New project" onClick={props.onNewProject} />
      <MenuItem testId="more-open" label="Open / Import…" onClick={props.onOpenImport} />
      <MenuItem testId="more-rename" label="Rename…" onClick={props.onRenameProject} />
      <MenuItem testId="more-duplicate" label="Duplicate" onClick={props.onDuplicateProject} />
      <MenuItem testId="more-delete" label="Delete…" onClick={props.onDeleteProject} />
      <MenuItem testId="more-export-3da" label="Export .3da" onClick={props.onExportProject} />
      <MenuItem testId="more-share-3da" label="Share .3da" onClick={props.onShareProject} />
      <MenuItem testId="more-export-stl" label="Export STL" onClick={props.onExportStl} />
      <MenuItem testId="more-export-3mf" label="Export 3MF" onClick={props.onExport3mf} />
      <MenuItem testId="more-export-step" label="Export STEP" onClick={props.onExportStep} />
      {(props.recentProjects ?? []).length > 0 ? <div className="morem__hd">RECENT</div> : null}
      {(props.recentProjects ?? []).map((project) => (
        <MenuItem
          key={project.id}
          testId={`more-recent-${project.id}`}
          label={project.name}
          onClick={() => {
            props.onOpenRecent?.(project.id);
          }}
        />
      ))}
      {(props.snapshots ?? []).length > 0 ? <div className="morem__hd">SNAPSHOTS</div> : null}
      {(props.snapshots ?? []).map((snapshot) => (
        <MenuItem
          key={snapshot.id}
          testId={`more-snapshot-${snapshot.id}`}
          label={snapshot.label}
          onClick={() => {
            props.onRestoreSnapshot?.(snapshot.id);
          }}
        />
      ))}
      <div className="morem__hd">VIEW</div>
      <MenuItem
        testId="more-show-sketch-dimensions"
        label="Show sketch dimensions"
        tag={props.showSketchDimensions ? 'On' : 'Off'}
        onClick={props.onToggleShowSketchDimensions}
      />
      <div className="morem__hd">APP</div>
      <MenuItem testId="more-command-search" label="Command search" tag="Later" disabled />
      <MenuItem testId="more-settings" label="Settings" tag="Later" disabled />
      <MenuItem testId="more-about" label="About" tag={`v${appVersion}`} onClick={props.onAbout} />
    </section>
  );
}
