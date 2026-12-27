import type { ChangeEvent, RefObject } from 'react';
import type {
  FileActionsMenuProps,
  FileMenuProject,
  Import3dDialogProps,
  ShareSheetTarget,
} from '@3da/ui';
import type { FileCommandsChromeProps } from './FileCommandsChrome';
import { APP_VERSION_LABEL } from '../appVersion';
import type { AppRuntime } from '../runtime';
import {
  deleteOpenProject,
  renameOpenProject,
  restoreSnapshot,
  saveOpenProjectAsNew,
  saveOpenProjectOverwrite,
  type ShowToast,
} from './projectFileActions';
import {
  closeCustomShareSheet,
  runUnifiedShareDownload,
  runUnifiedShareDrive,
  runUnifiedShareMore,
  type PreparedCustomShareFile,
} from './exportShareService';
import {
  createShareSheetDownloadHandler,
  createShareSheetDriveHandler,
  createShareSheetMoreHandler,
  type PreparedShareRef,
  type SvgShareBridge,
} from './shareSheetActions';

export {
  createShareSheetDownloadHandler,
  createShareSheetDriveHandler,
  createShareSheetMoreHandler,
  prepareShareSheetPayload,
  type PreparedShareEntry,
  type PreparedShareRef,
  type SvgShareBridge,
} from './shareSheetActions';

export type FileChromeState = {
  readonly inputRef: RefObject<HTMLInputElement | null>;
  readonly onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  readonly imageInputRef: RefObject<HTMLInputElement | null>;
  readonly onImageFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  readonly renameOpen: boolean;
  readonly renameValue: string;
  readonly setRenameOpen: (value: boolean) => void;
  readonly setRenameValue: (value: string) => void;
  readonly saveAsOpen: boolean;
  readonly saveAsTitle: string;
  readonly saveAsValue: string;
  readonly saveAsProjects: readonly FileMenuProject[];
  readonly setSaveAsOpen: (value: boolean) => void;
  readonly setSaveAsValue: (value: string) => void;
  readonly overwriteTarget: FileMenuProject | null;
  readonly setOverwriteTarget: (value: FileMenuProject | null) => void;
  readonly onProjectsChanged: () => void;
  readonly deleteOpen: boolean;
  readonly setDeleteOpen: (value: boolean) => void;
  readonly restoreId: string | null;
  readonly setRestoreId: (value: string | null) => void;
  readonly runtime: AppRuntime;
  readonly showToast: ShowToast;
  readonly run: (work: () => Promise<void>, fallback: string) => void;
  readonly aboutOpen: boolean;
  readonly setAboutOpen: (value: boolean) => void;
  readonly shareSheetTarget: ShareSheetTarget | null;
  readonly customShareEntry?: PreparedCustomShareFile | null | undefined;
  readonly setShareSheetTarget: (value: ShareSheetTarget | null) => void;
  readonly layFlatExport: boolean;
  readonly preserveAssemblyExport?: boolean | undefined;
  readonly hasReferenceScans?: boolean | undefined;
  readonly includeReferenceScans?: boolean | undefined;
  readonly onToggleIncludeReferenceScans?: (() => void) | undefined;
  readonly onShareSheetGoogleDrive: () => void;
  readonly onShareSheetDownload: () => void;
  readonly onShareSheetMore: () => void;
  readonly import3d: Omit<Import3dDialogProps, 'visible'> & { readonly open: boolean };
};

function normalizeProjectMatchName(name: string): string {
  return name
    .trim()
    .replace(/\.3da$/i, '')
    .trim()
    .toLowerCase();
}

function buildSaveAsChromeProps(state: FileChromeState) {
  return {
    saveAsOpen: state.saveAsOpen,
    saveAsTitle: state.saveAsTitle,
    saveAsValue: state.saveAsValue,
    saveAsProjects: state.saveAsProjects,
    currentProjectId: state.runtime.store.getDocument().id,
    onSaveAsValue: state.setSaveAsValue,
    onApplySaveAs: () => {
      const trimmed = state.saveAsValue.trim().slice(0, 80);
      if (!trimmed) return;
      const needle = normalizeProjectMatchName(trimmed);
      const existing = state.saveAsProjects.find(
        (entry) => normalizeProjectMatchName(entry.name) === needle,
      );
      if (existing) {
        state.setOverwriteTarget(existing);
        return;
      }
      state.setSaveAsOpen(false);
      state.run(async () => {
        await saveOpenProjectAsNew(state.runtime, trimmed, {
          reuseCurrentIdIfUntitledOrUnsaved: true,
        });
        state.onProjectsChanged();
        state.showToast(`Saved as ${trimmed}`);
      }, 'Save failed.');
    },
    onSelectSaveAsExisting: (project: FileMenuProject) => {
      state.setOverwriteTarget(project);
    },
    onCancelSaveAs: () => {
      state.setSaveAsOpen(false);
    },
    overwriteTarget: state.overwriteTarget,
    onConfirmOverwrite: () => {
      const target = state.overwriteTarget;
      if (!target) return;
      state.setOverwriteTarget(null);
      state.setSaveAsOpen(false);
      state.run(async () => {
        await saveOpenProjectOverwrite(state.runtime, target.id, target.name);
        state.onProjectsChanged();
        state.showToast(`Saved over ${target.name}`);
      }, 'Save failed.');
    },
    onCancelOverwrite: () => {
      state.setOverwriteTarget(null);
    },
  };
}

/** Maps hook state to FileCommandsChrome props, including confirm handlers. */
export function buildFileChromeProps(state: FileChromeState): FileCommandsChromeProps {
  return {
    inputRef: state.inputRef,
    onFileChange: state.onFileChange,
    imageInputRef: state.imageInputRef,
    onImageFileChange: state.onImageFileChange,
    renameOpen: state.renameOpen,
    renameValue: state.renameValue,
    onRenameValue: state.setRenameValue,
    onApplyRename: () => {
      state.setRenameOpen(false);
      state.run(async () => {
        await renameOpenProject(state.runtime, state.renameValue);
        state.onProjectsChanged();
        state.showToast(`Renamed to ${state.renameValue}`);
      }, 'Rename failed.');
    },
    onCancelRename: () => {
      state.setRenameOpen(false);
    },
    ...buildSaveAsChromeProps(state),
    deleteOpen: state.deleteOpen,
    onConfirmDelete: () => {
      state.setDeleteOpen(false);
      state.run(async () => {
        await deleteOpenProject(state.runtime);
        state.onProjectsChanged();
        state.showToast('Project deleted');
      }, 'Delete failed.');
    },
    onCancelDelete: () => {
      state.setDeleteOpen(false);
    },
    restoreOpen: state.restoreId !== null,
    onConfirmRestore: () => {
      const id = state.restoreId;
      state.setRestoreId(null);
      if (id) {
        state.run(async () => {
          await restoreSnapshot(state.runtime, id);
          state.onProjectsChanged();
          state.showToast('Snapshot restored');
        }, 'Restore failed.');
      }
    },
    onCancelRestore: () => {
      state.setRestoreId(null);
    },
    aboutOpen: state.aboutOpen,
    onCloseAbout: () => {
      state.setAboutOpen(false);
    },
    shareSheetTarget: state.customShareEntry ? null : state.shareSheetTarget,
    shareSheetItemLabel: state.customShareEntry?.itemLabel,
    shareSheetProjectName:
      state.customShareEntry?.projectName ?? state.runtime.store.getDocument().name,
    shareSheetLayFlat: state.customShareEntry
      ? Boolean(state.customShareEntry.laidFlat)
      : state.layFlatExport,
    shareSheetHasReferenceScans: state.hasReferenceScans,
    shareSheetIncludeReferenceScans: state.includeReferenceScans,
    onToggleShareSheetIncludeScans: state.onToggleIncludeReferenceScans,
    onShareLinkCopied: () => {
      state.showToast('Share link copied');
    },
    onShareLinkCopyError: () => {
      state.showToast('Could not copy share link', 'warn');
    },
    onShareSheetGoogleDrive: state.onShareSheetGoogleDrive,
    onShareSheetDownload: state.onShareSheetDownload,
    onShareSheetMore: state.onShareSheetMore,
    onCloseShareSheet: () => {
      if (state.customShareEntry) closeCustomShareSheet();
      state.setShareSheetTarget(null);
    },
    import3d: state.import3d,
    appVersion: APP_VERSION_LABEL,
  };
}

/** Builds FileCommandsChrome props including Google Drive, Download, and More Share sheet handlers. */
export function buildProjectFilesChromeProps(
  state: Omit<
    FileChromeState,
    'onShareSheetGoogleDrive' | 'onShareSheetDownload' | 'onShareSheetMore'
  > & {
    readonly fileMenu: Pick<
      FileActionsMenuProps,
      'onShareStl' | 'onShare3mf' | 'onShareStep' | 'onShareObj' | 'onShareGlb'
    >;
    readonly svgShareBridgeRef?: { readonly current: SvgShareBridge | undefined } | undefined;
    readonly preparedShareRef?: PreparedShareRef | undefined;
  },
): FileCommandsChromeProps {
  const preserveAssemblyExport = state.preserveAssemblyExport ?? false;
  const includeReferenceScans = state.includeReferenceScans ?? false;
  const custom = state.customShareEntry ?? null;
  const onShareSheetGoogleDrive = custom
    ? () => {
        runUnifiedShareDrive(custom, state.showToast, closeCustomShareSheet);
      }
    : createShareSheetDriveHandler({
        target: state.shareSheetTarget,
        layFlatExport: state.layFlatExport,
        preserveAssemblyExport,
        includeReferenceScans,
        svgShareBridgeRef: state.svgShareBridgeRef,
        preparedShareRef: state.preparedShareRef,
        setShareSheetTarget: state.setShareSheetTarget,
        runtime: state.runtime,
        showToast: state.showToast,
      });
  const onShareSheetDownload = custom
    ? () => {
        runUnifiedShareDownload(custom, state.showToast, closeCustomShareSheet);
      }
    : createShareSheetDownloadHandler({
        target: state.shareSheetTarget,
        layFlatExport: state.layFlatExport,
        preserveAssemblyExport,
        includeReferenceScans,
        svgShareBridgeRef: state.svgShareBridgeRef,
        setShareSheetTarget: state.setShareSheetTarget,
        runtime: state.runtime,
        showToast: state.showToast,
      });
  const onShareSheetMore = custom
    ? () => {
        runUnifiedShareMore(custom, state.showToast, closeCustomShareSheet);
      }
    : createShareSheetMoreHandler({
        target: state.shareSheetTarget,
        layFlatExport: state.layFlatExport,
        preserveAssemblyExport,
        includeReferenceScans,
        fileMenu: state.fileMenu,
        svgShareBridgeRef: state.svgShareBridgeRef,
        preparedShareRef: state.preparedShareRef,
        setShareSheetTarget: state.setShareSheetTarget,
        runtime: state.runtime,
        showToast: state.showToast,
        run: state.run,
      });
  return buildFileChromeProps({
    ...state,
    onShareSheetGoogleDrive,
    onShareSheetDownload,
    onShareSheetMore,
  });
}
