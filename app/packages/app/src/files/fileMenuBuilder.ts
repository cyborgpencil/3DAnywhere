import { setDisplayUnitCommand } from '@3da/core';
import type { FileActionsMenuProps, ShareSheetTarget } from '@3da/ui';
import { APP_VERSION_LABEL } from '../appVersion';
import { openProjectScreen } from '../projectScreen/projectScreenBus';
import type { AppRuntime } from '../runtime';
import { getLoadedFileTransfer, loadFileTransfer, requireFileTransfer } from './fileTransferLoader';
import { loadSvgFeature } from './svgLoader';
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
  readonly onOpenImport3d?: (() => void) | undefined;
  readonly onImportImage?: (() => void) | undefined;
  readonly onSaveProject?: (() => void) | undefined;
  readonly onSaveAsProject?: (() => void) | undefined;
  readonly onMenuOpen?: (() => void) | undefined;
  readonly onOpenShareSheet?: ((target?: ShareSheetTarget) => void) | undefined;
  readonly onRenameProject: () => void;
  readonly onDeleteProject: () => void;
  readonly onRestoreSnapshot: (id: string) => void;
  readonly onAbout: () => void;
  readonly onDiagnostics?: (() => void) | undefined;
  readonly onCopyErrorReport?: (() => void) | undefined;
  readonly errorReportTag?: string | undefined;
  readonly onStorageDiagnostics?: (() => void) | undefined;
  readonly storageUsageTag?: string | undefined;
  readonly schemaWarning?: string | undefined;
  readonly layFlatExport?: boolean | undefined;
  readonly onToggleLayFlatExport?: (() => void) | undefined;
  readonly preserveAssemblyExport?: boolean | undefined;
  readonly onTogglePreserveAssemblyExport?: (() => void) | undefined;
  readonly hasReferenceScans?: boolean | undefined;
  readonly includeScansInShare?: boolean | undefined;
  readonly onToggleIncludeScansInShare?: (() => void) | undefined;
};

function buildSharePrefs(draft: FileMenuDraft) {
  return {
    layFlatExport: draft.layFlatExport ?? true,
    onToggleLayFlatExport: draft.onToggleLayFlatExport,
    preserveAssemblyExport: draft.preserveAssemblyExport ?? false,
    onTogglePreserveAssemblyExport: draft.onTogglePreserveAssemblyExport,
    hasReferenceScans: draft.hasReferenceScans,
    includeScansInShare: draft.includeScansInShare ?? false,
    onToggleIncludeScansInShare: draft.onToggleIncludeScansInShare,
  };
}

function buildTransferCallbacks(draft: FileMenuDraft) {
  const { runtime, showToast, run } = draft;
  const layFlat = draft.layFlatExport ?? true;
  const preserveAssembly = draft.preserveAssemblyExport ?? false;
  const transfer = (
    work: (mod: Awaited<ReturnType<typeof requireFileTransfer>>) => Promise<unknown>,
    fallback: string,
  ) => {
    return () => {
      const loaded = getLoadedFileTransfer();
      const exec = loaded
        ? async () => {
            await work(loaded);
          }
        : async () => {
            await work(await requireFileTransfer());
          };
      run(exec, fallback);
    };
  };
  return {
    ...buildSharePrefs(draft),
    onExportProject: transfer(
      (mod) => mod.exportProjectArchive(runtime, showToast, false),
      'Export failed.',
    ),
    onShareProject: transfer(
      (mod) =>
        mod.exportProjectArchive(runtime, showToast, true, {
          includeReferenceScans: draft.includeScansInShare ?? false,
        }),
      'Share failed.',
    ),
    onExportStl: transfer(
      (mod) => mod.exportMeshFile(runtime, showToast, 'stl', { layFlat, preserveAssembly }),
      'STL export failed.',
    ),
    onShareStl: transfer(
      (mod) =>
        mod.exportMeshFile(runtime, showToast, 'stl', { layFlat, preserveAssembly, share: true }),
      'STL share failed.',
    ),
    onExport3mf: transfer(
      (mod) => mod.exportMeshFile(runtime, showToast, '3mf', { layFlat, preserveAssembly }),
      '3MF export failed.',
    ),
    onShare3mf: transfer(
      (mod) =>
        mod.exportMeshFile(runtime, showToast, '3mf', { layFlat, preserveAssembly, share: true }),
      '3MF share failed.',
    ),
    onExportStep: transfer((mod) => mod.exportStepFile(runtime, showToast), 'STEP export failed.'),
    onShareStep: transfer(
      (mod) => mod.exportStepFile(runtime, showToast, { share: true }),
      'STEP share failed.',
    ),
    onExportObj: transfer(
      (mod) => mod.exportMeshFile(runtime, showToast, 'obj'),
      'OBJ export failed.',
    ),
    onShareObj: transfer(
      (mod) => mod.exportMeshFile(runtime, showToast, 'obj', { share: true }),
      'OBJ share failed.',
    ),
    onExportGlb: transfer(
      (mod) => mod.exportMeshFile(runtime, showToast, 'glb'),
      'GLB export failed.',
    ),
    onShareGlb: transfer(
      (mod) => mod.exportMeshFile(runtime, showToast, 'glb', { share: true }),
      'GLB share failed.',
    ),
  };
}

/** Builds Settings/Files menu file-command callbacks from session state. */
export function buildFileMenu(draft: FileMenuDraft): FileActionsMenuProps {
  const { runtime, showToast, run } = draft;
  return {
    appVersion: APP_VERSION_LABEL,
    recentProjects: draft.recent,
    snapshots: draft.snapshots,
    onNewProject: () => {
      run(async () => {
        await startNewProject(runtime);
        draft.clearToast?.();
      }, 'Could not create a new project.');
    },
    onOpenProjects: openProjectScreen,
    onOpenImport: draft.onOpenImport,
    onOpenImport3d: draft.onOpenImport3d,
    onImportImage: draft.onImportImage,
    onSaveProject: draft.onSaveProject,
    onSaveAsProject: draft.onSaveAsProject,
    onMenuOpen: () => {
      void loadFileTransfer()
        .then((mod) => {
          mod.prewarmStepExport(runtime);
        })
        .catch(() => undefined);
      void loadSvgFeature().catch(() => undefined);
      draft.onMenuOpen?.();
    },
    ...buildTransferCallbacks(draft),
    ...(draft.onOpenShareSheet ? { onOpenShareSheet: draft.onOpenShareSheet } : {}),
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
    onCopyErrorReport: draft.onCopyErrorReport,
    errorReportTag: draft.errorReportTag,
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
