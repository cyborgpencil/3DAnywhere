import { useRef, useState, type ReactElement } from 'react';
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
import { MenuActionItem, MenuToggleItem, type FileActionsMenuProps } from './fileMenuTypes';
import { SvgMenuItems } from './SvgMenuItems';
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

function ProjectExportItems(
  props: FileActionsMenuProps & { readonly onClose?: (() => void) | undefined },
): ReactElement {
  const c = props.onClose;
  return (
    <>
      {props.onToggleLayFlatExport ? (
        <MenuToggleItem
          testId="settings-export-lay-flat"
          label="Lay flat for 3D print"
          checked={props.layFlatExport ?? true}
          tooltip="Orient every part flat on Z = 0 for STL and 3MF print exports"
          onToggle={props.onToggleLayFlatExport}
        />
      ) : null}
      <MenuActionItem
        testId="settings-export-stl"
        label="Export STL"
        onClick={closeThen(c, props.onExportStl)}
      />
      <MenuActionItem
        testId="settings-export-3mf"
        label="Export 3MF"
        onClick={closeThen(c, props.onExport3mf)}
      />
      <MenuActionItem
        testId="settings-export-step"
        label="Export STEP"
        onClick={closeThen(c, props.onExportStep)}
      />
      <SvgMenuItems
        menu="settings"
        onImport={closeThen(c, props.onImportSvg)}
        onExport={closeThen(c, props.onExportSvg)}
      />
    </>
  );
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
      <MenuActionItem
        testId="settings-export-3da"
        label="Export .3da"
        onClick={closeThen(c, props.onExportProject)}
      />
      <MenuActionItem
        testId="settings-share-3da"
        label="Share .3da"
        onClick={closeThen(c, props.onShareProject)}
      />
      <ProjectExportItems {...props} />
    </>
  );
}

function RecentAndSnapshotsSections(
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
      {(props.snapshots ?? []).length > 0 ? <div className="morem__hd">SNAPSHOTS</div> : null}
      {(props.snapshots ?? []).map((snapshot) => (
        <MenuActionItem
          key={snapshot.id}
          testId={`settings-snapshot-${snapshot.id}`}
          label={snapshot.label}
          onClick={() => {
            c?.();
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
  if (!isFeatureEnabled('navigationPresets') || !navigationPrefs || !hasChangeHandler) {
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
  onAbout,
}: {
  readonly appVersion: string;
  readonly onClose?: (() => void) | undefined;
  readonly onStorageDiagnostics?: (() => void) | undefined;
  readonly storageUsageTag?: string | undefined;
  readonly onCommandSearch?: (() => void) | undefined;
  readonly onDiagnostics?: (() => void) | undefined;
  readonly onAbout?: (() => void) | undefined;
}): ReactElement {
  return (
    <>
      {isFeatureEnabled('storageDiagnosticsPanel') && onStorageDiagnostics ? (
        <MenuActionItem
          testId="settings-storage-diagnostics"
          label="Storage & diagnostics…"
          tag={storageUsageTag}
          tooltip="Local browser storage, snapshots & diagnostics log"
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
  if (
    !navOpen ||
    !isFeatureEnabled('navigationPresets') ||
    !navigationPrefs ||
    !onChangeNavigationPrefs
  ) {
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
        <RecentAndSnapshotsSections {...props} onClose={onClose} />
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
        <SettingsAppearanceRow
          transparency={menuTransparency}
          onChange={onChangeMenuTransparency}
        />
        <SettingsNavigationSection
          navigationPrefs={navigationPrefs}
          hasChangeHandler={Boolean(onChangeNavigationPrefs)}
          onToggleNav={() => {
            setNavOpen((open) => !open);
          }}
        />
        <SettingsFooterActions
          appVersion={appVersion}
          onClose={onClose}
          onStorageDiagnostics={props.onStorageDiagnostics}
          storageUsageTag={props.storageUsageTag}
          onCommandSearch={props.onCommandSearch}
          onDiagnostics={props.onDiagnostics}
          onAbout={props.onAbout}
        />
      </section>
      {renderNavigationPanel(navOpen, navigationPrefs, onChangeNavigationPrefs, () => {
        setNavOpen(false);
      })}
    </>
  );
}
