import { useRef, type ReactElement } from 'react';
import {
  DEFAULT_MENU_TRANSPARENCY,
  MAX_MENU_TRANSPARENCY,
  MIN_MENU_TRANSPARENCY,
  clampMenuTransparency,
} from '../shell/menuTransparency';
import { handleMenuKeyDown, useDialogAutoFocus } from './dialogHooks';
import { MenuActionItem, type FileActionsMenuProps } from './fileMenuTypes';
import { SvgMenuItems } from './SvgMenuItems';
import './popups.css';

export type SettingsMenuProps = FileActionsMenuProps & {
  readonly menuTransparency?: number | undefined;
  readonly onChangeMenuTransparency?: ((percent: number) => void) | undefined;
};

function ProjectMenuItems(props: FileActionsMenuProps): ReactElement {
  return (
    <>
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
    </>
  );
}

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

function SettingsAppearanceRow({
  transparency,
  onChange,
}: {
  readonly transparency?: number | undefined;
  readonly onChange?: ((percent: number) => void) | undefined;
}): ReactElement {
  const value = clampMenuTransparency(transparency ?? DEFAULT_MENU_TRANSPARENCY);
  return (
    <div className="settingsm__appearance">
      <div className="settingsm__appearance-hd">
        <span>Appearance</span>
        <button
          type="button"
          className="settingsm__reset"
          data-testid="settings-menu-transparency-reset"
          data-tooltip="Reset menu transparency to 20%"
          onClick={() => {
            onChange?.(DEFAULT_MENU_TRANSPARENCY);
          }}
        >
          Reset to default
        </button>
      </div>
      <label className="settingsm__slider-row">
        <span className="settingsm__slider-head">
          <span>Menu transparency</span>
          <span className="morem__tag" data-testid="settings-menu-transparency-value">
            {String(value)}%
          </span>
        </span>
        <input
          type="range"
          min={MIN_MENU_TRANSPARENCY}
          max={MAX_MENU_TRANSPARENCY}
          step={1}
          value={value}
          aria-label="Menu transparency"
          aria-valuetext={`${String(value)}%`}
          className="settingsm__range"
          data-testid="settings-menu-transparency"
          onChange={(e) => {
            onChange?.(Number(e.target.value));
          }}
        />
      </label>
    </div>
  );
}

/** Settings menu opened from the bottom-right rail button. */
export function SettingsMenu({
  appVersion = '0.0.0',
  menuTransparency,
  onChangeMenuTransparency,
  ...props
}: SettingsMenuProps): ReactElement {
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
      <ProjectMenuItems {...props} />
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
      {props.onToggleLockedViewGrid ? (
        <MenuActionItem
          testId="settings-locked-view-grid"
          label="Show locked-view grid"
          tag={props.showLockedViewGrid ? 'ON' : 'OFF'}
          tooltip="Show background grid only while a view is locked (default Off)"
          onClick={props.onToggleLockedViewGrid}
        />
      ) : null}
      <SettingsAppearanceRow transparency={menuTransparency} onChange={onChangeMenuTransparency} />
      <MenuActionItem
        testId="settings-command-search"
        label="Command search"
        tag="Ctrl+K"
        tooltip="Command search (Ctrl+K)"
        onClick={props.onCommandSearch}
      />
      {props.onDiagnostics ? (
        <MenuActionItem
          testId="settings-diagnostics"
          label="Diagnostics…"
          tooltip="Local diagnostics log and canvas-only screenshot"
          onClick={props.onDiagnostics}
        />
      ) : null}
      <MenuActionItem
        testId="settings-about"
        label="About"
        tag={`v${appVersion}`}
        onClick={props.onAbout}
      />
    </section>
  );
}
