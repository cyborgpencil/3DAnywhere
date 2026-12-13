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
  /** Opens the Project Screen (every stored project with its thumbnail and location). */
  readonly onOpenProjects?: (() => void) | undefined;
  readonly onOpenImport?: (() => void) | undefined;
  readonly onSaveProject?: (() => void) | undefined;
  readonly onSaveAsProject?: (() => void) | undefined;
  readonly onMenuOpen?: (() => void) | undefined;
  readonly onExportProject?: (() => void) | undefined;
  readonly onShareProject?: (() => void) | undefined;
  readonly layFlatExport?: boolean | undefined;
  readonly onToggleLayFlatExport?: (() => void) | undefined;
  readonly onExportStl?: (() => void) | undefined;
  readonly onExport3mf?: (() => void) | undefined;
  readonly onExportStep?: (() => void) | undefined;
  readonly onRenameProject?: (() => void) | undefined;
  readonly onDuplicateProject?: (() => void) | undefined;
  readonly onDeleteProject?: (() => void) | undefined;
  readonly onOpenRecent?: ((id: NodeId) => void) | undefined;
  readonly onRestoreSnapshot?: ((id: string) => void) | undefined;
  readonly onAbout?: (() => void) | undefined;
  readonly onDiagnostics?: (() => void) | undefined;
  readonly onStorageDiagnostics?: (() => void) | undefined;
  readonly storageUsageTag?: string | undefined;
  readonly onCommandSearch?: (() => void) | undefined;
  readonly onImportSvg?: (() => void) | undefined;
  readonly onImportImage?: (() => void) | undefined;
  readonly onExportSvg?: (() => void) | undefined;
  readonly onExportMachine?: (() => void) | undefined;
  readonly displayUnit?: 'mm' | 'in' | undefined;
  readonly onToggleUnits?: (() => void) | undefined;
  readonly showLockedViewGrid?: boolean | undefined;
  readonly onToggleLockedViewGrid?: (() => void) | undefined;
  readonly schemaWarning?: string | undefined;
};

export function MenuActionItem(props: {
  readonly testId: string;
  readonly label: string;
  readonly tag?: string | undefined;
  readonly tooltip?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly onClick?: (() => void) | undefined;
}): ReactElement {
  const isDisabled = props.disabled ?? props.onClick === undefined;
  const button = (
    <button
      type="button"
      role="menuitem"
      className="morem__item"
      data-testid={props.testId}
      data-tooltip={!isDisabled ? props.tooltip : undefined}
      disabled={isDisabled}
      onClick={props.onClick}
    >
      <span>{props.label}</span>
      {props.tag ? <span className="morem__tag">{props.tag}</span> : null}
    </button>
  );
  if (isDisabled && props.tooltip) {
    return (
      <span className="btn-tip-slot" data-tooltip={props.tooltip}>
        {button}
      </span>
    );
  }
  return button;
}

export function MenuToggleItem(props: {
  readonly testId: string;
  readonly label: string;
  readonly checked: boolean;
  readonly tooltip?: string | undefined;
  readonly onToggle?: (() => void) | undefined;
}): ReactElement {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={props.checked}
      className={props.checked ? 'morem__item morem__item--on' : 'morem__item'}
      data-testid={props.testId}
      data-tooltip={props.tooltip}
      onClick={props.onToggle}
    >
      <span>{props.label}</span>
      <span className={props.checked ? 'morem__chk morem__chk--on' : 'morem__chk'}>
        {props.checked ? 'ON' : 'OFF'}
      </span>
    </button>
  );
}
