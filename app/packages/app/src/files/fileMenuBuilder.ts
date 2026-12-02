import { setDisplayUnitCommand } from '@3da/core';
import type { FileActionsMenuProps } from '@3da/ui';
import { shareOrDownloadFile } from '@3da/io';
import type { AppRuntime } from '../runtime';
import {
  buildMeshExport,
  buildProjectArchive,
  buildStepExport,
  duplicateOpenProject,
  openStoredProject,
  startNewProject,
  type ShowToast,
} from './projectFileActions';

export type FileMenuDraft = {
  readonly runtime: AppRuntime;
  readonly showToast: ShowToast;
  readonly run: (work: () => Promise<void>, fallback: string) => void;
  readonly recent: FileActionsMenuProps['recentProjects'];
  readonly snapshots: FileActionsMenuProps['snapshots'];
  readonly onOpenImport: () => void;
  readonly onRenameProject: () => void;
  readonly onDeleteProject: () => void;
  readonly onRestoreSnapshot: (id: string) => void;
  readonly onAbout: () => void;
};

async function exportArchive(
  runtime: AppRuntime,
  showToast: ShowToast,
  shared: boolean,
): Promise<void> {
  const file = buildProjectArchive(runtime);
  const mode = await shareOrDownloadFile(file);
  await runtime.storage.markExported(runtime.store.getDocument().id);
  if (shared) {
    showToast(mode === 'share' ? 'Share sheet opened' : `Exported ${file.name}`);
    return;
  }
  showToast(`Exported ${file.name}`);
}

async function exportMesh(
  runtime: AppRuntime,
  showToast: ShowToast,
  format: 'stl' | '3mf',
): Promise<void> {
  const file = buildMeshExport(runtime, format);
  if (!file) {
    showToast('Nothing to export. Import or extrude a solid first.', 'warn');
    return;
  }
  await shareOrDownloadFile(file);
  showToast(`Exported ${file.name}`);
}

/** Builds Settings/Files menu file-command callbacks from session state. */
export function buildFileMenu(draft: FileMenuDraft): FileActionsMenuProps {
  const { runtime, showToast, run } = draft;
  return {
    appVersion: '0.0.0',
    recentProjects: draft.recent,
    snapshots: draft.snapshots,
    onNewProject: () => {
      run(async () => {
        await startNewProject(runtime);
        showToast('New project');
      }, 'Could not create a new project.');
    },
    onOpenImport: draft.onOpenImport,
    onExportProject: () => {
      run(async () => {
        await exportArchive(runtime, showToast, false);
      }, 'Export failed.');
    },
    onShareProject: () => {
      run(async () => {
        await exportArchive(runtime, showToast, true);
      }, 'Share failed.');
    },
    onExportStl: () => {
      run(async () => {
        await exportMesh(runtime, showToast, 'stl');
      }, 'STL export failed.');
    },
    onExport3mf: () => {
      run(async () => {
        await exportMesh(runtime, showToast, '3mf');
      }, '3MF export failed.');
    },
    onExportStep: () => {
      run(async () => {
        const file = await buildStepExport(runtime);
        if (!file) {
          showToast('STEP export needs a solid body (Extrude or imported STEP).', 'warn');
          return;
        }
        await shareOrDownloadFile(file);
        showToast(`Exported ${file.name}`);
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
    displayUnit: runtime.store.getDocument().units.displayUnit,
    onToggleUnits: () => {
      const unit = runtime.store.getDocument().units.displayUnit;
      runtime.store.dispatch(setDisplayUnitCommand(unit === 'mm' ? 'in' : 'mm'));
    },
  };
}
