import type { ChangeEvent, RefObject } from 'react';
import { isFileShareSupported, type ShareExportResult } from '@3da/io';
import type {
  FileActionsMenuProps,
  FileMenuProject,
  Import3dDialogProps,
  ShareSheetTarget,
} from '@3da/ui';
import type { FileCommandsChromeProps } from './FileCommandsChrome';
import { APP_VERSION_LABEL } from '../appVersion';
import type { AppRuntime } from '../runtime';
import { getLoadedFileTransfer, requireFileTransfer } from './fileTransferLoader';
import {
  deleteOpenProject,
  renameOpenProject,
  restoreSnapshot,
  saveOpenProjectAsNew,
  saveOpenProjectOverwrite,
  type ShowToast,
} from './projectFileActions';

export type SvgShareBridge = {
  readonly shareQuickSvg: () => Promise<ShareExportResult | 'empty'>;
  readonly downloadQuickSvg: () => Promise<boolean>;
  readonly saveQuickSvgToDrive: () => Promise<boolean>;
};

type TransferModule = Awaited<ReturnType<typeof requireFileTransfer>>;

function invokeTransferSyncOrAsync<T>(
  work: (mod: TransferModule) => Promise<T>,
  fallback: string,
  showToast: ShowToast,
): Promise<T | undefined> {
  const loaded = getLoadedFileTransfer();
  const promise = loaded ? work(loaded) : requireFileTransfer().then(work);
  return promise.catch((error: unknown) => {
    showToast(error instanceof Error ? error.message : fallback, 'warn');
    return undefined;
  });
}

function invokeNativeShareForTarget(args: {
  readonly target: ShareSheetTarget;
  readonly layFlatExport: boolean;
  readonly preserveAssemblyExport: boolean;
  readonly svgShareBridgeRef?: { readonly current: SvgShareBridge | undefined } | undefined;
  readonly runtime: AppRuntime;
  readonly showToast: ShowToast;
  readonly preferProjectLinkFallback: boolean;
}): Promise<ShareExportResult | 'empty' | undefined> {
  const { target, runtime, showToast, layFlatExport, preserveAssemblyExport } = args;
  if (target === 'svg') {
    const bridge = args.svgShareBridgeRef?.current;
    if (!bridge) {
      showToast('Open a sketch before exporting SVG.', 'warn');
      return Promise.resolve('empty');
    }
    return bridge.shareQuickSvg();
  }
  if (target === 'stl' || target === '3mf' || target === 'obj' || target === 'glb') {
    return invokeTransferSyncOrAsync(
      (mod) =>
        mod.exportMeshFile(runtime, showToast, target, {
          layFlat: layFlatExport,
          preserveAssembly: preserveAssemblyExport,
          share: true,
        }),
      `${target.toUpperCase()} share failed.`,
      showToast,
    ).then((res) => (res === 'exported' ? 'unavailable' : res));
  }
  if (target === 'step') {
    return invokeTransferSyncOrAsync(
      (mod) => mod.exportStepFile(runtime, showToast, { share: true }),
      'STEP share failed.',
      showToast,
    ).then((res) => (res === 'exported' ? 'unavailable' : res));
  }
  if (target === '3da' || !args.preferProjectLinkFallback) {
    return invokeTransferSyncOrAsync(
      (mod) => mod.exportProjectArchive(runtime, showToast, true),
      'Share failed.',
      showToast,
    ).then((res) => (res === 'exported' ? 'unavailable' : res));
  }
  return invokeTransferSyncOrAsync(
    (mod) => mod.shareProjectOrLink(runtime, showToast),
    'Share failed.',
    showToast,
  );
}

/** Creates the synchronous `More` callback for the Share choices sheet. */
export function createShareSheetMoreHandler(args: {
  readonly target: ShareSheetTarget | null;
  readonly layFlatExport?: boolean | undefined;
  readonly preserveAssemblyExport?: boolean | undefined;
  readonly fileMenu?: Pick<
    FileActionsMenuProps,
    'onShareStl' | 'onShare3mf' | 'onShareStep' | 'onShareObj' | 'onShareGlb'
  >;
  readonly svgShareBridgeRef?: { readonly current: SvgShareBridge | undefined } | undefined;
  readonly setShareSheetTarget?: ((next: ShareSheetTarget | null) => void) | undefined;
  readonly runtime: AppRuntime;
  readonly showToast: ShowToast;
  readonly run: (work: () => Promise<void>, fallback: string) => void;
}): () => void {
  return () => {
    const target = args.target ?? 'project';
    void invokeNativeShareForTarget({
      target,
      layFlatExport: args.layFlatExport ?? true,
      preserveAssemblyExport: args.preserveAssemblyExport ?? false,
      svgShareBridgeRef: args.svgShareBridgeRef,
      runtime: args.runtime,
      showToast: args.showToast,
      preferProjectLinkFallback: target === 'project',
    }).then((result) => {
      if (result === 'shared' || result === 'shared-txt') {
        args.setShareSheetTarget?.(null);
      }
    });
  };
}

/** Creates the explicit Download callback for the Share choices sheet. */
export function createShareSheetDownloadHandler(args: {
  readonly target: ShareSheetTarget | null;
  readonly layFlatExport: boolean;
  readonly preserveAssemblyExport: boolean;
  readonly svgShareBridgeRef?: { readonly current: SvgShareBridge | undefined } | undefined;
  readonly setShareSheetTarget: (next: ShareSheetTarget | null) => void;
  readonly runtime: AppRuntime;
  readonly showToast: ShowToast;
}): () => void {
  return () => {
    const target = args.target ?? 'project';
    args.setShareSheetTarget(null);
    if (target === 'svg') {
      void args.svgShareBridgeRef?.current?.downloadQuickSvg();
      return;
    }
    if (target === 'stl' || target === '3mf' || target === 'obj' || target === 'glb') {
      void invokeTransferSyncOrAsync(
        (mod) =>
          mod.exportMeshFile(args.runtime, args.showToast, target, {
            layFlat: args.layFlatExport,
            preserveAssembly: args.preserveAssemblyExport,
          }),
        `${target.toUpperCase()} export failed.`,
        args.showToast,
      );
      return;
    }
    if (target === 'step') {
      void invokeTransferSyncOrAsync(
        (mod) => mod.exportStepFile(args.runtime, args.showToast),
        'STEP export failed.',
        args.showToast,
      );
      return;
    }
    void invokeTransferSyncOrAsync(
      (mod) => mod.exportProjectArchive(args.runtime, args.showToast, false),
      'Export failed.',
      args.showToast,
    );
  };
}

/** Creates the Google Drive callback: native share sheet on Android, save + Drive tab on desktop. */
export function createShareSheetDriveHandler(args: {
  readonly target: ShareSheetTarget | null;
  readonly layFlatExport: boolean;
  readonly preserveAssemblyExport: boolean;
  readonly svgShareBridgeRef?: { readonly current: SvgShareBridge | undefined } | undefined;
  readonly setShareSheetTarget: (next: ShareSheetTarget | null) => void;
  readonly runtime: AppRuntime;
  readonly showToast: ShowToast;
}): () => void {
  return () => {
    const target = args.target ?? 'project';
    if (isFileShareSupported()) {
      void invokeNativeShareForTarget({
        target,
        layFlatExport: args.layFlatExport,
        preserveAssemblyExport: args.preserveAssemblyExport,
        svgShareBridgeRef: args.svgShareBridgeRef,
        runtime: args.runtime,
        showToast: args.showToast,
        preferProjectLinkFallback: false,
      }).then((result) => {
        if (result === 'shared' || result === 'shared-txt') {
          args.setShareSheetTarget(null);
        }
      });
      return;
    }
    if (target === 'svg') {
      const bridge = args.svgShareBridgeRef?.current;
      if (!bridge) {
        args.showToast('Open a sketch before exporting SVG.', 'warn');
        return;
      }
      void bridge.saveQuickSvgToDrive().then((ok) => {
        if (ok) args.setShareSheetTarget(null);
      });
      return;
    }
    if (target === 'stl' || target === '3mf' || target === 'obj' || target === 'glb') {
      void invokeTransferSyncOrAsync(
        (mod) =>
          Promise.resolve(
            mod.saveMeshToGoogleDrive(args.runtime, args.showToast, target, {
              layFlat: args.layFlatExport,
              preserveAssembly: args.preserveAssemblyExport,
            }),
          ),
        `${target.toUpperCase()} export failed.`,
        args.showToast,
      ).then((ok) => {
        if (ok) args.setShareSheetTarget(null);
      });
      return;
    }
    if (target === 'step') {
      void invokeTransferSyncOrAsync(
        (mod) => mod.saveStepToGoogleDrive(args.runtime, args.showToast),
        'STEP export failed.',
        args.showToast,
      ).then((ok) => {
        if (ok) args.setShareSheetTarget(null);
      });
      return;
    }
    void invokeTransferSyncOrAsync(
      (mod) => mod.saveProjectToGoogleDrive(args.runtime, args.showToast),
      'Export failed.',
      args.showToast,
    ).then((ok) => {
      if (ok) args.setShareSheetTarget(null);
    });
  };
}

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
  readonly setShareSheetTarget: (value: ShareSheetTarget | null) => void;
  readonly layFlatExport: boolean;
  readonly preserveAssemblyExport?: boolean | undefined;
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
    shareSheetTarget: state.shareSheetTarget,
    shareSheetProjectName: state.runtime.store.getDocument().name,
    shareSheetLayFlat: state.layFlatExport,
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
  },
): FileCommandsChromeProps {
  const preserveAssemblyExport = state.preserveAssemblyExport ?? false;
  const onShareSheetGoogleDrive = createShareSheetDriveHandler({
    target: state.shareSheetTarget,
    layFlatExport: state.layFlatExport,
    preserveAssemblyExport,
    svgShareBridgeRef: state.svgShareBridgeRef,
    setShareSheetTarget: state.setShareSheetTarget,
    runtime: state.runtime,
    showToast: state.showToast,
  });
  const onShareSheetDownload = createShareSheetDownloadHandler({
    target: state.shareSheetTarget,
    layFlatExport: state.layFlatExport,
    preserveAssemblyExport,
    svgShareBridgeRef: state.svgShareBridgeRef,
    setShareSheetTarget: state.setShareSheetTarget,
    runtime: state.runtime,
    showToast: state.showToast,
  });
  const onShareSheetMore = createShareSheetMoreHandler({
    target: state.shareSheetTarget,
    layFlatExport: state.layFlatExport,
    preserveAssemblyExport,
    fileMenu: state.fileMenu,
    svgShareBridgeRef: state.svgShareBridgeRef,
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
