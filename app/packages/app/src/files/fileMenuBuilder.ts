import { isFeatureEnabled, setDisplayUnitCommand } from '@3da/core';
import type { FileActionsMenuProps } from '@3da/ui';
import { openProjectScreen } from '../projectScreen/projectScreenBus';
import type { AppRuntime } from '../runtime';
import { requireFileTransfer } from './fileTransferLoader';
import {
  duplicateOpenProject,
  openStoredProject,
  startNewProject,
  type ShowToast,
} from './projectFileActions';

export type FileMenuDraft = {
  readonly runtime: AppRuntime;
  readonly showToast: ShowToast;
  readonly clearToast?: (() => void) | undefined;
  readonly run: (work: () => Promise<void>, fallback: string) => void;
  readonly recent: FileActionsMenuProps['recentProjects'];
  readonly snapshots: FileActionsMenuProps['snapshots'];
  readonly onOpenImport: () => void;
  readonly onImportImage?: (() => void) | undefined;
  readonly onSaveProject?: (() => void) | undefined;
  readonly onSaveAsProject?: (() => void) | undefined;
  readonly onMenuOpen?: (() => void) | undefined;
  readonly onRenameProject: () => void;
  readonly onDeleteProject: () => void;
  readonly onRestoreSnapshot: (id: string) => void;
  readonly onAbout: () => void;
  readonly onDiagnostics?: (() => void) | undefined;
  readonly onStorageDiagnostics?: (() => void) | undefined;
  readonly storageUsageTag?: string | undefined;
  readonly schemaWarning?: string | undefined;
  readonly layFlatExport?: boolean | undefined;
  readonly onToggleLayFlatExport?: (() => void) | undefined;
};

/** Builds Settings/Files menu file-command callbacks from session state. */
export function buildFileMenu(draft: FileMenuDraft): FileActionsMenuProps {
  const { runtime, showToast, run } = draft;
  const layFlat = draft.layFlatExport ?? true;
  return {
    appVersion: '0.0.0',
    recentProjects: draft.recent,
    snapshots: draft.snapshots,
    onNewProject: () => {
      run(async () => {
        await startNewProject(runtime);
        draft.clearToast?.();
      }, 'Could not create a new project.');
    },
    onOpenProjects: isFeatureEnabled('projectScreen') ? openProjectScreen : undefined,
    onOpenImport: draft.onOpenImport,
    onImportImage: draft.onImportImage,
    onSaveProject: draft.onSaveProject,
    onSaveAsProject: draft.onSaveAsProject,
    onMenuOpen: draft.onMenuOpen,
    onExportProject: () => {
      run(async () => {
        const mod = await requireFileTransfer();
        await mod.exportProjectArchive(runtime, showToast, false);
      }, 'Export failed.');
    },
    onShareProject: () => {
      run(async () => {
        const mod = await requireFileTransfer();
        await mod.exportProjectArchive(runtime, showToast, true);
      }, 'Share failed.');
    },
    layFlatExport: layFlat,
    onToggleLayFlatExport: draft.onToggleLayFlatExport,
    onExportStl: () => {
      run(async () => {
        const mod = await requireFileTransfer();
        await mod.exportMeshFile(runtime, showToast, 'stl', { layFlat });
      }, 'STL export failed.');
    },
    onExport3mf: () => {
      run(async () => {
        const mod = await requireFileTransfer();
        await mod.exportMeshFile(runtime, showToast, '3mf', { layFlat });
      }, '3MF export failed.');
    },
    onExportStep: () => {
      run(async () => {
        const mod = await requireFileTransfer();
        await mod.exportStepFile(runtime, showToast);
      }, 'STEP export failed.');
    },
    onRenameProject: draft.onRenameProject,
    onDuplicateProject: () => {
      run(async () => {
        await duplicateOpenProject(runtime);
        showToast('Duplicated project');
      }, 'Duplicate failed.');
    },
    onDeleteProject: draft.onDeleteProject,
    onOpenRecent: (id) => {
      run(async () => {
        await openStoredProject(runtime, id);
        showToast('Opened project');
      }, 'Open failed.');
    },
    onRestoreSnapshot: draft.onRestoreSnapshot,
    onAbout: draft.onAbout,
    onDiagnostics: draft.onDiagnostics,
    onStorageDiagnostics: draft.onStorageDiagnostics,
    storageUsageTag: draft.storageUsageTag,
    displayUnit: runtime.store.getDocument().units.displayUnit,
    onToggleUnits: () => {
      const unit = runtime.store.getDocument().units.displayUnit;
      runtime.store.dispatch(setDisplayUnitCommand(unit === 'mm' ? 'in' : 'mm'));
    },
    schemaWarning: draft.schemaWarning,
  };
}
