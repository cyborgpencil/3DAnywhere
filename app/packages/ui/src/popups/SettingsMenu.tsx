import { useRef, type ReactElement } from 'react';
import { handleMenuKeyDown, useDialogAutoFocus } from './dialogHooks';
import { MenuActionItem, type FileActionsMenuProps } from './fileMenuTypes';
import { SvgMenuItems } from './SvgMenuItems';
import './popups.css';

export type SettingsMenuProps = FileActionsMenuProps;

function RecentAndSnapshotsSections(props: FileActionsMenuProps): ReactElement {
  return (
    <>
      {(props.recentProjects ?? []).length > 0 ? <div className="morem__hd">RECENT</div> : null}
      {(props.recentProjects ?? []).map((project) => (
        <MenuActionItem
          key={project.id}
          testId={`settings-recent-${project.id}`}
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
          testId={`settings-snapshot-${snapshot.id}`}
          label={snapshot.label}
          onClick={() => {
            props.onRestoreSnapshot?.(snapshot.id);
          }}
        />
      ))}
    </>
  );
}

/** Settings menu opened from the bottom-right rail button. */
export function SettingsMenu({ appVersion = '0.0.0', ...props }: SettingsMenuProps): ReactElement {
  const menuRef = useRef<HTMLElement>(null);
  useDialogAutoFocus(menuRef);
  return (
    <section
      ref={menuRef}
      tabIndex={-1}
      className="settingsm"
      role="menu"
      aria-label="Settings"
      data-testid="settings-menu"
      onKeyDown={(e) => {
        handleMenuKeyDown(e, menuRef.current);
      }}
    >
      <div className="morem__hd">PROJECT</div>
      <MenuActionItem
        testId="settings-new-project"
        label="New project"
        onClick={props.onNewProject}
      />
      <MenuActionItem testId="settings-open" label="Open / Import…" onClick={props.onOpenImport} />
      <MenuActionItem testId="settings-rename" label="Rename…" onClick={props.onRenameProject} />
      <MenuActionItem
        testId="settings-duplicate"
        label="Duplicate"
        onClick={props.onDuplicateProject}
      />
      <MenuActionItem testId="settings-delete" label="Delete…" onClick={props.onDeleteProject} />
      <MenuActionItem
        testId="settings-export-3da"
        label="Export .3da"
        onClick={props.onExportProject}
      />
      <MenuActionItem
        testId="settings-share-3da"
        label="Share .3da"
        onClick={props.onShareProject}
      />
      <MenuActionItem testId="settings-export-stl" label="Export STL" onClick={props.onExportStl} />
      <MenuActionItem testId="settings-export-3mf" label="Export 3MF" onClick={props.onExport3mf} />
      <MenuActionItem
        testId="settings-export-step"
        label="Export STEP"
        onClick={props.onExportStep}
      />
      <SvgMenuItems menu="settings" onImport={props.onImportSvg} onExport={props.onExportSvg} />
      <RecentAndSnapshotsSections {...props} />
      {props.onToggleUnits ? (
        <MenuActionItem
          testId="settings-units"
          label={`Units: ${props.displayUnit === 'in' ? 'in' : 'mm'}`}
          tag="toggle"
          tooltip="Toggle millimetres and inches"
          onClick={props.onToggleUnits}
        />
      ) : null}
      <div className="morem__hd">APP</div>
      <MenuActionItem
        testId="settings-command-search"
        label="Command search"
        tag="Ctrl+K"
        tooltip="Command search (Ctrl+K)"
        onClick={props.onCommandSearch}
      />
      <MenuActionItem
        testId="settings-about"
        label="About"
        tag={`v${appVersion}`}
        onClick={props.onAbout}
      />
    </section>
  );
}
