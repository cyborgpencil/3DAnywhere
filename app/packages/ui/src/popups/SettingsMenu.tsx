import { useEffect, useRef, useState, type ReactElement } from 'react';
import { isFeatureEnabled, type WorkspaceNavigation } from '@3da/core';
import { NAVIGATION_PRESETS } from '@3da/input';
import { UiIcon } from '../components/Icons';
import {
  DEFAULT_MENU_TRANSPARENCY,
  MAX_MENU_TRANSPARENCY,
  MIN_MENU_TRANSPARENCY,
  clampMenuTransparency,
} from '../shell/menuTransparency';
import { NavigationPresetsPanel } from './NavigationPresetsPanel';
import { handleMenuKeyDown, useDialogAutoFocus, useOutsideClickClose } from './dialogHooks';
import { ExportActionsSection, MenuActionItem, type FileActionsMenuProps } from './fileMenuTypes';
import './popups.css';

export type SettingsMenuProps = FileActionsMenuProps & {
  readonly menuTransparency?: number | undefined;
  readonly onChangeMenuTransparency?: ((percent: number) => void) | undefined;
  readonly navigationPrefs?: WorkspaceNavigation | undefined;
  readonly onChangeNavigationPrefs?: ((next: WorkspaceNavigation) => void) | undefined;
  readonly onClose?: (() => void) | undefined;
};

function closeThen(onClose: (() => void) | undefined, fn: (() => void) | undefined) {
  if (!fn) return undefined;
  return () => {
    onClose?.();
    fn();
  };
}

function ProjectMenuItems(
  props: FileActionsMenuProps & { readonly onClose?: (() => void) | undefined },
): ReactElement {
  const c = props.onClose;
  return (
    <>
      <div className="morem__hd">PROJECT</div>
      {props.onOpenProjects ? (
        <MenuActionItem
          testId="settings-projects"
          label="Projects…"
          onClick={closeThen(c, props.onOpenProjects)}
        />
      ) : null}
      <MenuActionItem
        testId="settings-new-project"
        label="New project"
        onClick={closeThen(c, props.onNewProject)}
      />
      <MenuActionItem
        testId="settings-open"
        label="Open / Import…"
        onClick={closeThen(c, props.onOpenImport)}
      />
      {props.onOpenImport3d ? (
        <MenuActionItem
          testId="settings-import-3d"
          label="Import 3D…"
          tooltip="Import STL, STEP, IGES, 3MF, OBJ, PLY, or glTF/GLB with units selection"
          onClick={closeThen(c, props.onOpenImport3d)}
        />
      ) : null}
      <MenuActionItem
        testId="settings-save"
        label="Save"
        tooltip="Save changes to the open project in browser storage"
        onClick={closeThen(c, props.onSaveProject)}
      />
      <MenuActionItem
        testId="settings-save-as"
        label="Save As…"
        tooltip="Save as a new project or overwrite an existing saved project"
        onClick={closeThen(c, props.onSaveAsProject)}
      />
      <MenuActionItem
        testId="settings-rename"
        label="Rename…"
        onClick={closeThen(c, props.onRenameProject)}
      />
      <MenuActionItem
        testId="settings-duplicate"
        label="Duplicate"
        onClick={closeThen(c, props.onDuplicateProject)}
      />
      <MenuActionItem
        testId="settings-delete"
        label="Delete…"
        onClick={closeThen(c, props.onDeleteProject)}
      />
      {props.onOpenShareSheet ? (
        <MenuActionItem
          testId="settings-share"
          label="Share…"
          tooltip="Share project (Google Drive, Download, Messages, Email, Copy)"
          onClick={closeThen(c, () => {
            props.onOpenShareSheet?.('project');
          })}
        />
      ) : null}
      <ExportActionsSection menu="settings" actions={props} onClose={c} />
    </>
  );
}

function RecentProjectsSection(
  props: FileActionsMenuProps & { readonly onClose?: (() => void) | undefined },
): ReactElement {
  const c = props.onClose;
  return (
    <>
      {(props.recentProjects ?? []).length > 0 ? <div className="morem__hd">RECENT</div> : null}
      {(props.recentProjects ?? []).map((project) => (
        <MenuActionItem
          key={project.id}
          testId={`settings-recent-${project.id}`}
          label={project.name}
          onClick={() => {
            c?.();
            props.onOpenRecent?.(project.id);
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
function SettingsMenuHeader({
  onClose,
}: {
  readonly onClose?: (() => void) | undefined;
}): ReactElement {
  return (
    <div className="morem__hd-row">
      <div className="morem__hd">SETTINGS</div>
      {onClose ? (
        <button
          type="button"
          className="morem__close"
          aria-label="Close Settings menu"
          data-tooltip="Close (Esc)"
          onPointerDown={(e) => {
            e.preventDefault();
          }}
          onClick={onClose}
          data-testid="settings-menu-close"
        >
          <UiIcon name="x" size={13} />
        </button>
      ) : null}
    </div>
  );
}

function SettingsNavigationSection({
  navigationPrefs,
  hasChangeHandler,
  onToggleNav,
}: {
  readonly navigationPrefs?: WorkspaceNavigation | undefined;
  readonly hasChangeHandler: boolean;
  readonly onToggleNav: () => void;
}): ReactElement | null {
  if (!navigationPrefs || !hasChangeHandler) {
    return null;
  }
  const navPresetLabel = NAVIGATION_PRESETS[navigationPrefs.preset].label;
  return (
    <MenuActionItem
      testId="settings-navigation"
      label="Navigation…"
      tag={navPresetLabel}
      tooltip="Mouse, keyboard & touch navigation presets"
      onClick={onToggleNav}
    />
  );
}

function SettingsFooterActions({
  appVersion,
  onClose,
  onStorageDiagnostics,
  storageUsageTag,
  onCommandSearch,
  onDiagnostics,
  onCopyErrorReport,
  errorReportTag,
  onAbout,
}: {
  readonly appVersion: string;
  readonly onClose?: (() => void) | undefined;
  readonly onStorageDiagnostics?: (() => void) | undefined;
  readonly storageUsageTag?: string | undefined;
  readonly onCommandSearch?: (() => void) | undefined;
  readonly onDiagnostics?: (() => void) | undefined;
  readonly onCopyErrorReport?: (() => void) | undefined;
  readonly errorReportTag?: string | undefined;
  readonly onAbout?: (() => void) | undefined;
}): ReactElement {
  return (
    <>
      {isFeatureEnabled('storageDiagnosticsPanel') && onStorageDiagnostics ? (
        <MenuActionItem
          testId="settings-storage-diagnostics"
          label="Storage & diagnostics…"
          tag={storageUsageTag}
          tooltip="Local browser storage & diagnostics log"
          onClick={closeThen(onClose, onStorageDiagnostics)}
        />
      ) : null}
      <MenuActionItem
        testId="settings-command-search"
        label="Command search"
        tag="Ctrl+K"
        tooltip="Command search (Ctrl+K)"
        onClick={closeThen(onClose, onCommandSearch)}
      />
      {onDiagnostics ? (
        <MenuActionItem
          testId="settings-diagnostics"
          label="Diagnostics…"
          tooltip="Local diagnostics log and canvas-only screenshot"
          onClick={closeThen(onClose, onDiagnostics)}
        />
      ) : null}
      {onCopyErrorReport ? (
        <MenuActionItem
          testId="settings-copy-error-report"
          label="Copy error report"
          tag={errorReportTag}
          tooltip="Copy scrubbed local crash log (last 50) to clipboard"
          onClick={closeThen(onClose, onCopyErrorReport)}
        />
      ) : null}
      <MenuActionItem
        testId="settings-about"
        label="About"
        tag={`v${appVersion}`}
        onClick={closeThen(onClose, onAbout)}
      />
    </>
  );
}

function renderNavigationPanel(
  navOpen: boolean,
  navigationPrefs: WorkspaceNavigation | undefined,
  onChangeNavigationPrefs: ((next: WorkspaceNavigation) => void) | undefined,
  onCloseNav: () => void,
): ReactElement | null {
  if (!navOpen || !navigationPrefs || !onChangeNavigationPrefs) {
    return null;
  }
  return (
    <NavigationPresetsPanel
      prefs={navigationPrefs}
      onChange={onChangeNavigationPrefs}
      onClose={onCloseNav}
    />
  );
}

function SettingsAppSection({
  props,
  menuTransparency,
  onChangeMenuTransparency,
  navigationPrefs,
  hasNavHandler,
  onToggleNav,
}: {
  readonly props: Pick<
    SettingsMenuProps,
    | 'displayUnit'
    | 'onToggleUnits'
    | 'showLockedViewGrid'
    | 'onToggleLockedViewGrid'
    | 'onStorageDiagnostics'
    | 'storageUsageTag'
    | 'onCommandSearch'
    | 'onDiagnostics'
    | 'onCopyErrorReport'
    | 'errorReportTag'
    | 'onAbout'
    | 'onClose'
  > & { readonly appVersion: string };
  readonly menuTransparency: SettingsMenuProps['menuTransparency'];
  readonly onChangeMenuTransparency: SettingsMenuProps['onChangeMenuTransparency'];
  readonly navigationPrefs: WorkspaceNavigation | undefined;
  readonly hasNavHandler: boolean;
  readonly onToggleNav: () => void;
}): ReactElement {
  return (
    <>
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
          label="Show grid"
          tag={props.showLockedViewGrid ? 'ON' : 'OFF'}
          tooltip="Toggle ground and sketch grid (Shift+G)"
          onClick={props.onToggleLockedViewGrid}
        />
      ) : null}
      <SettingsAppearanceRow transparency={menuTransparency} onChange={onChangeMenuTransparency} />
      <SettingsNavigationSection
        navigationPrefs={navigationPrefs}
        hasChangeHandler={hasNavHandler}
        onToggleNav={onToggleNav}
      />
      <SettingsFooterActions
        appVersion={props.appVersion}
        onClose={props.onClose}
        onStorageDiagnostics={props.onStorageDiagnostics}
        storageUsageTag={props.storageUsageTag}
        onCommandSearch={props.onCommandSearch}
        onDiagnostics={props.onDiagnostics}
        onCopyErrorReport={props.onCopyErrorReport}
        errorReportTag={props.errorReportTag}
        onAbout={props.onAbout}
      />
    </>
  );
}

export function SettingsMenu({
  appVersion = '0.0.0',
  menuTransparency,
  onChangeMenuTransparency,
  navigationPrefs,
  onChangeNavigationPrefs,
  onClose,
  ...props
}: SettingsMenuProps): ReactElement {
  const menuRef = useRef<HTMLElement>(null);
  const [navOpen, setNavOpen] = useState(false);
  const onMenuOpenRef = useRef(props.onMenuOpen);
  onMenuOpenRef.current = props.onMenuOpen;
  useEffect(() => {
    onMenuOpenRef.current?.();
  }, []);
  useDialogAutoFocus(menuRef);
  useOutsideClickClose(menuRef, true, onClose, ['rail-settings', 'navigation-presets-panel']);
  return (
    <>
      <section
        ref={menuRef}
        tabIndex={-1}
        className="settingsm"
        role="menu"
        aria-label="Settings"
        data-testid="settings-menu"
        onKeyDown={(e) => {
          handleMenuKeyDown(e, menuRef.current, onClose);
        }}
      >
        <SettingsMenuHeader onClose={onClose} />
        <ProjectMenuItems {...props} onClose={onClose} />
        <RecentProjectsSection {...props} onClose={onClose} />
        <SettingsAppSection
          props={{ ...props, appVersion, onClose }}
          menuTransparency={menuTransparency}
          onChangeMenuTransparency={onChangeMenuTransparency}
          navigationPrefs={navigationPrefs}
          hasNavHandler={Boolean(onChangeNavigationPrefs)}
          onToggleNav={() => {
            setNavOpen((open) => !open);
          }}
        />
      </section>
      {renderNavigationPanel(navOpen, navigationPrefs, onChangeNavigationPrefs, () => {
        setNavOpen(false);
      })}
    </>
  );
}
