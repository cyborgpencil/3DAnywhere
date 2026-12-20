import { useEffect, useRef, type ReactElement } from 'react';
import { CURRENT_SCHEMA_VERSION } from '@3da/core';
import { UiIcon } from '../components/Icons';
import { handleMenuKeyDown, useDialogAutoFocus, useOutsideClickClose } from './dialogHooks';
import { ExportActionsSection, MenuActionItem, type FileActionsMenuProps } from './fileMenuTypes';
import './popups.css';

export type FilesMenuProps = FileActionsMenuProps & {
  readonly onClose?: (() => void) | undefined;
};

function closeThen(onClose: (() => void) | undefined, fn: (() => void) | undefined) {
  if (!fn) return undefined;
  return () => {
    onClose?.();
    fn();
  };
}

function FilesExtraLists(
  props: Pick<
    FilesMenuProps,
    'recentProjects' | 'snapshots' | 'onOpenRecent' | 'onRestoreSnapshot'
  >,
): ReactElement {
  return (
    <>
      {(props.recentProjects ?? []).length > 0 ? <div className="morem__hd">RECENT</div> : null}
      {(props.recentProjects ?? []).map((project) => (
        <MenuActionItem
          key={project.id}
          testId={`files-recent-${project.id}`}
          label={project.name}
          onClick={() => {
            props.onOpenRecent?.(project.id);
          }}
        />
      ))}
      {(props.snapshots ?? []).length > 0 ? <div className="morem__hd">SNAPSHOTS</div> : null}
      {(props.snapshots ?? []).map((snapshot) => (
        <MenuActionItem
          key={snapshot.id}
          testId={`files-snapshot-${snapshot.id}`}
          label={snapshot.label}
          onClick={() => {
            props.onRestoreSnapshot?.(snapshot.id);
          }}
        />
      ))}
    </>
  );
}

function FilesPrimaryActions(props: FilesMenuProps): ReactElement {
  return (
    <>
      <div className="morem__hd">FILES</div>
      {props.onOpenProjects ? (
        <MenuActionItem
          testId="files-projects"
          label="Projects…"
          tooltip="See every project with its picture and location"
          onClick={props.onOpenProjects}
        />
      ) : null}
      <MenuActionItem testId="files-new-project" label="New project" onClick={props.onNewProject} />
      <MenuActionItem testId="files-open" label="Open / Import…" onClick={props.onOpenImport} />
      {props.onOpenImport3d ? (
        <MenuActionItem
          testId="files-import-3d"
          label="Import 3D…"
          tooltip="Import STL, STEP, IGES, 3MF, OBJ, PLY, or glTF/GLB with units selection"
          onClick={closeThen(props.onClose, props.onOpenImport3d)}
        />
      ) : null}
      <MenuActionItem
        testId="files-save"
        label="Save"
        tooltip="Save changes to the open project in browser storage"
        onClick={closeThen(props.onClose, props.onSaveProject)}
      />
      <MenuActionItem
        testId="files-save-as"
        label="Save As…"
        tooltip="Save as a new project or overwrite an existing saved project"
        onClick={closeThen(props.onClose, props.onSaveAsProject)}
      />
      {props.onImportImage ? (
        <MenuActionItem
          testId="files-import-image"
          label="Import image…"
          tooltip="Import PNG, JPEG, or WebP reference image"
          onClick={props.onImportImage}
        />
      ) : null}
      <MenuActionItem testId="files-rename" label="Rename…" onClick={props.onRenameProject} />
      <MenuActionItem
        testId="files-duplicate"
        label="Duplicate"
        onClick={props.onDuplicateProject}
      />
      <MenuActionItem testId="files-delete" label="Delete…" onClick={props.onDeleteProject} />
      <ExportActionsSection menu="files" actions={props} onShareClose={props.onClose} />
      {props.onExportMachine ? (
        <MenuActionItem
          testId="files-export-machine"
          label="Export for machine…"
          tooltip="Export sketch as G-code for laser or pen plotter"
          onClick={props.onExportMachine}
        />
      ) : null}
    </>
  );
}

/** Files menu opened from the bottom-right Files tab: shows project name and file actions. */
export function FilesMenu(props: FilesMenuProps): ReactElement {
  const menuRef = useRef<HTMLElement>(null);
  const onMenuOpenRef = useRef(props.onMenuOpen);
  onMenuOpenRef.current = props.onMenuOpen;
  useEffect(() => {
    onMenuOpenRef.current?.();
  }, []);
  useDialogAutoFocus(menuRef);
  useOutsideClickClose(menuRef, true, props.onClose, ['bottom-files']);
  return (
    <section
      ref={menuRef}
      tabIndex={-1}
      className="filesm"
      role="menu"
      aria-label="Files"
      data-testid="files-menu"
      onKeyDown={(e) => {
        handleMenuKeyDown(e, menuRef.current, props.onClose);
      }}
    >
      <div className="morem__hd-row">
        <div className="filesm__project" data-testid="files-project-name">
          {props.projectName ?? 'Untitled'}
        </div>
        {props.onClose ? (
          <button
            type="button"
            className="morem__close"
            aria-label="Close Files menu"
            data-tooltip="Close (Esc)"
            onPointerDown={(e) => {
              e.preventDefault();
            }}
            onClick={props.onClose}
            data-testid="files-menu-close"
          >
            <UiIcon name="x" size={13} />
          </button>
        ) : null}
      </div>
      {props.schemaWarning ? (
        <div
          className="filesm__warn"
          role="status"
          data-testid="files-schema-warning"
          data-tooltip={`Older app versions cannot open schema ${String(CURRENT_SCHEMA_VERSION)} files.`}
        >
          {props.schemaWarning}
        </div>
      ) : null}
      <FilesPrimaryActions {...props} />
      <FilesExtraLists
        recentProjects={props.recentProjects}
        snapshots={props.snapshots}
        onOpenRecent={props.onOpenRecent}
        onRestoreSnapshot={props.onRestoreSnapshot}
      />
    </section>
  );
}
