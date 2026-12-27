import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type ReactElement,
} from 'react';
import { CURRENT_SCHEMA_VERSION, getScanNodes, isFeatureEnabled } from '@3da/core';
import type { FileActionsMenuProps, FileMenuProject, ShareSheetTarget } from '@3da/ui';
import type { PrintabilityOverlayVisual } from '@3da/render';
import { getAppCrashLog, getAppDiagnosticsLogger } from '@3da/io';
import { copyCrashErrorReport } from '../errors/crashLogService';
import { openDiagnosticsModal, reportCorruptFileError } from '../errors/errorsBus';
import { openStorageDiagnosticsModal } from '../settings/settingsBus';
import {
  consumeOpenPlaceAfterImport,
  registerImageUiHandlers,
  triggerOpenPlaceImage,
} from '../images/imageUiBridge';
import { loadProjectImagesFeature } from '../images/projectImagesLoader';
import type { AppRuntime } from '../runtime';
import {
  getCustomShareSheet,
  subscribeCustomShareSheet,
  type PreparedCustomShareFile,
} from './exportShareService';
import { FileCommandsChrome } from './FileCommandsChrome';
import { buildProjectFilesChromeProps, type SvgShareBridge } from './fileChromeProps';
import { buildFileMenu } from './fileMenuBuilder';
import { useImport3dDialog } from './import3d/useImport3dDialog';
import { loadFileTransfer, requireFileTransfer } from './fileTransferLoader';
import { useFileLists, useIncludeScansInShare, useLayFlatExport } from './useProjectFileHooks';
import { useShareSheetPrep } from './useShareSheetPrep';
import {
  canSaveOpenProjectDirectly,
  listSavedProjectsForSaveAs,
  saveOpenProject,
  type ShowToast,
} from './projectFileActions';

export type ProjectFilesWorkspace = {
  readonly fileMenu: FileActionsMenuProps;
  readonly chrome: ReactElement;
  readonly printabilityOverlay?: PrintabilityOverlayVisual | null | undefined;
};

function asErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return 'The file operation failed.';
}

function importPickedImage(
  runtime: AppRuntime,
  file: File,
  showToast: ShowToast,
  run: (work: () => Promise<void>, fallback: string) => void,
): void {
  run(async () => {
    const [{ importImageBytes }, buffer] = await Promise.all([
      import('../images/imageTransfer'),
      file.arrayBuffer(),
    ]);
    const imageId = await importImageBytes(runtime, file.name, new Uint8Array(buffer), showToast);
    if (
      imageId &&
      (consumeOpenPlaceAfterImport() || runtime.store.getDocument().activeSketchId === null)
    ) {
      triggerOpenPlaceImage(imageId);
    }
  }, 'Image import failed.');
}

function useImagePickerBridge(
  runtime: AppRuntime,
  imageInputRef: { readonly current: HTMLInputElement | null },
  showToast: ShowToast,
  run: (work: () => Promise<void>, fallback: string) => void,
) {
  useEffect(
    () =>
      registerImageUiHandlers({
        openPicker: () => {
          void loadProjectImagesFeature().catch(() => undefined);
          imageInputRef.current?.click();
        },
        importFile: (file) => {
          importPickedImage(runtime, file, showToast, run);
        },
      }),
    [runtime, imageInputRef, showToast, run],
  );
  return (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) importPickedImage(runtime, file, showToast, run);
  };
}

function useSchemaMigrationWarning(runtime: AppRuntime, docId: string): string | undefined {
  const schemaNotice = useSyncExternalStore(
    runtime.workspace.subscribe,
    runtime.workspace.getSchemaMigrationNotice,
  );
  if (!schemaNotice || schemaNotice.docId !== docId) return undefined;
  return `Opened schema ${String(schemaNotice.fromSchema)} file. Saving writes schema ${String(CURRENT_SCHEMA_VERSION)}, which older apps refuse.`;
}

function useProjectImportHandler(runtime: AppRuntime, showToast: ShowToast) {
  return (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    void (async () => {
      try {
        const [mod, buffer] = await Promise.all([requireFileTransfer(), file.arrayBuffer()]);
        await mod.importBytes(runtime, file.name, new Uint8Array(buffer), showToast);
      } catch (error: unknown) {
        const message = asErrorMessage(error) || 'Import failed.';
        getAppDiagnosticsLogger().log('error', 'import', `${file.name}: ${message}`);
        reportCorruptFileError(file.name, message);
      }
    })();
  };
}

function formatCompactStorageMb(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb.toFixed(1)} MB`;
}

function useStorageUsageTag(enabled: boolean): string | undefined {
  const [tag, setTag] = useState<string | undefined>(undefined);
  useEffect(() => {
    const storageApi =
      typeof navigator !== 'undefined'
        ? (navigator as { readonly storage?: StorageManager | undefined }).storage
        : undefined;
    if (!enabled || typeof storageApi?.estimate !== 'function') {
      return;
    }
    let cancelled = false;
    void storageApi
      .estimate()
      .then((est) => {
        if (!cancelled && typeof est.usage === 'number') {
          setTag(formatCompactStorageMb(est.usage));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [enabled]);
  return tag;
}

function useProjectModalState() {
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [saveAsOpen, setSaveAsOpen] = useState(false);
  const [saveAsTitle, setSaveAsTitle] = useState('Save As');
  const [saveAsValue, setSaveAsValue] = useState('');
  const [saveAsProjects, setSaveAsProjects] = useState<readonly FileMenuProject[]>([]);
  const [overwriteTarget, setOverwriteTarget] = useState<FileMenuProject | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [restoreId, setRestoreId] = useState<string | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [shareSheetTarget, setShareSheetTarget] = useState<ShareSheetTarget | null>(null);
  const openSaveAs = (
    title: string,
    defaultName: string,
    projects: readonly FileMenuProject[],
  ): void => {
    setSaveAsTitle(title);
    setSaveAsValue(defaultName);
    setSaveAsProjects(projects);
    setOverwriteTarget(null);
    setSaveAsOpen(true);
  };
  return {
    renameOpen,
    setRenameOpen,
    renameValue,
    setRenameValue,
    saveAsOpen,
    setSaveAsOpen,
    saveAsTitle,
    saveAsValue,
    setSaveAsValue,
    saveAsProjects,
    overwriteTarget,
    setOverwriteTarget,
    openSaveAs,
    deleteOpen,
    setDeleteOpen,
    restoreId,
    setRestoreId,
    aboutOpen,
    setAboutOpen,
    shareSheetTarget,
    setShareSheetTarget,
  };
}

function buildSaveProjectHandlers(args: {
  readonly runtime: AppRuntime;
  readonly showToast: ShowToast;
  readonly bumpListVersion: () => void;
  readonly openSaveAs: (
    title: string,
    defaultName: string,
    projects: readonly FileMenuProject[],
  ) => void;
  readonly run: (work: () => Promise<void>, fallback: string) => void;
}) {
  return {
    onSaveProject: () => {
      args.run(async () => {
        if (await canSaveOpenProjectDirectly(args.runtime)) {
          await saveOpenProject(args.runtime);
          args.bumpListVersion();
          args.showToast('Saved');
          return;
        }
        const projects = await listSavedProjectsForSaveAs(args.runtime);
        args.openSaveAs('Save project', args.runtime.store.getDocument().name, projects);
      }, 'Save failed.');
    },
    onSaveAsProject: () => {
      args.run(async () => {
        const projects = await listSavedProjectsForSaveAs(args.runtime);
        args.openSaveAs('Save As', args.runtime.store.getDocument().name, projects);
      }, 'Could not open Save As.');
    },
  };
}

function buildMenuPickerHandlers(args: {
  readonly runtime: AppRuntime;
  readonly inputRef: { readonly current: HTMLInputElement | null };
  readonly imageInputRef: { readonly current: HTMLInputElement | null };
  readonly setRenameValue: (value: string) => void;
  readonly setRenameOpen: (value: boolean) => void;
  readonly setDeleteOpen: (value: boolean) => void;
  readonly setRestoreId: (id: string | null) => void;
  readonly setAboutOpen: (value: boolean) => void;
}) {
  return {
    onOpenImport: () => {
      void loadFileTransfer().catch(() => undefined);
      args.inputRef.current?.click();
    },
    onImportImage: () => {
      void loadProjectImagesFeature().catch(() => undefined);
      args.imageInputRef.current?.click();
    },
    onRenameProject: () => {
      args.setRenameValue(args.runtime.store.getDocument().name);
      args.setRenameOpen(true);
    },
    onDeleteProject: () => {
      args.setDeleteOpen(true);
    },
    onRestoreSnapshot: args.setRestoreId,
    onAbout: () => {
      args.setAboutOpen(true);
    },
  };
}

function useCrashErrorReportCount(enabled: boolean, refreshTick: number): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void getAppCrashLog()
      .count()
      .then((n) => {
        if (!cancelled) setCount(n);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [enabled, refreshTick]);
  return count;
}

function buildErrorReportMenuProps(
  runtime: AppRuntime,
  enabled: boolean,
  errorCount: number,
  showToast: ShowToast,
) {
  return {
    onCopyErrorReport: enabled
      ? () => {
          void copyCrashErrorReport({
            mode: runtime.modeView.getSnapshot().mode,
            showToast,
          });
        }
      : undefined,
    errorReportTag: enabled && errorCount > 0 ? String(errorCount) : undefined,
  };
}

function toImport3dChromeProps(dialog: ReturnType<typeof useImport3dDialog>) {
  return {
    open: dialog.open,
    busy: dialog.busy,
    error: dialog.error,
    stagedFile: dialog.stagedInfo,
    units: dialog.units,
    onPickFile: dialog.pickFile,
    onChangeUnits: dialog.changeUnits,
    onConfirm: dialog.confirmImport,
    onCancel: dialog.closeDialog,
  };
}

function useRunToast(showToast: ShowToast) {
  return (work: () => Promise<void>, fallback: string): void => {
    void work().catch((error: unknown) => {
      showToast(asErrorMessage(error) || fallback, 'warn');
    });
  };
}

type FilesWorkspaceArgs = {
  readonly runtime: AppRuntime;
  readonly showToast: ShowToast;
  readonly clearToast?: (() => void) | undefined;
  readonly run: (work: () => Promise<void>, fallback: string) => void;
  readonly bumpListVersion: () => void;
  readonly inputRef: { readonly current: HTMLInputElement | null };
  readonly imageInputRef: { readonly current: HTMLInputElement | null };
  readonly modal: ReturnType<typeof useProjectModalState>;
  readonly lists: ReturnType<typeof useFileLists>;
  readonly errorReportCount: number;
  readonly storageUsageTag?: string | undefined;
  readonly schemaWarning?: string | undefined;
  readonly layFlat: ReturnType<typeof useLayFlatExport>;
  readonly showPreserveToggle: boolean;
  readonly preserveAssemblyExport: boolean;
  readonly hasReferenceScans: boolean;
  readonly scanShare: ReturnType<typeof useIncludeScansInShare>;
  readonly import3dDialog: ReturnType<typeof useImport3dDialog>;
  readonly share: ReturnType<typeof useShareSheetPrep>;
  readonly customShareEntry: PreparedCustomShareFile | null;
  readonly onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  readonly onImageFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  readonly svgShareBridgeRef?: { readonly current: SvgShareBridge | undefined } | undefined;
};

function buildFilesWorkspaceProps(args: FilesWorkspaceArgs): ProjectFilesWorkspace {
  const { runtime, showToast, run, modal, layFlat, preserveAssemblyExport } = args;
  const fileMenu = buildFileMenu({
    runtime,
    showToast,
    clearToast: args.clearToast,
    run,
    recent: args.lists.recent,
    snapshots: args.lists.snapshots,
    onOpenImport3d: args.import3dDialog.openDialog,
    ...buildMenuPickerHandlers({
      runtime,
      inputRef: args.inputRef,
      imageInputRef: args.imageInputRef,
      ...modal,
    }),
    ...buildSaveProjectHandlers({
      runtime,
      showToast,
      bumpListVersion: args.bumpListVersion,
      openSaveAs: modal.openSaveAs,
      run,
    }),
    onMenuOpen: args.bumpListVersion,
    onOpenShareSheet: args.share.onOpenShareSheet,
    onDiagnostics: openDiagnosticsModal,
    ...buildErrorReportMenuProps(runtime, true, args.errorReportCount, showToast),
    onStorageDiagnostics: openStorageDiagnosticsModal,
    storageUsageTag: args.storageUsageTag,
    schemaWarning: args.schemaWarning,
    layFlatExport: layFlat.layFlatExport,
    onToggleLayFlatExport: layFlat.onToggleLayFlatExport,
    preserveAssemblyExport,
    onTogglePreserveAssemblyExport: args.showPreserveToggle
      ? layFlat.onTogglePreserveAssemblyExport
      : undefined,
    hasReferenceScans: args.hasReferenceScans,
    includeScansInShare: args.scanShare.includeScansInShare,
    onToggleIncludeScansInShare: args.scanShare.onToggleIncludeScansInShare,
  });
  const chromeProps = buildProjectFilesChromeProps({
    inputRef: args.inputRef,
    onFileChange: args.onFileChange,
    imageInputRef: args.imageInputRef,
    onImageFileChange: args.onImageFileChange,
    ...modal,
    customShareEntry: args.customShareEntry,
    fileMenu,
    svgShareBridgeRef: args.svgShareBridgeRef,
    preparedShareRef: args.share.preparedShareRef,
    layFlatExport: layFlat.layFlatExport,
    preserveAssemblyExport,
    hasReferenceScans: args.hasReferenceScans,
    includeReferenceScans: args.scanShare.includeScansInShare,
    onToggleIncludeReferenceScans: args.scanShare.onToggleIncludeScansInShare,
    onProjectsChanged: args.bumpListVersion,
    runtime,
    showToast,
    run,
    import3d: toImport3dChromeProps(args.import3dDialog),
  });
  return { fileMenu, chrome: <FileCommandsChrome {...chromeProps} /> };
}

/** Owns the Settings/Files menu file commands, hidden file input, and confirm dialogs. */
export function useProjectFiles(
  runtime: AppRuntime,
  showToast: ShowToast,
  clearToast?: () => void,
  onEnterPartMode?: () => void,
  svgShareBridgeRef?: { readonly current: SvgShareBridge | undefined },
): ProjectFilesWorkspace {
  const inputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const modal = useProjectModalState();
  const [listVersion, setListVersion] = useState(0);
  const errorReportCount = useCrashErrorReportCount(true, listVersion);
  const bumpListVersion = (): void => {
    setListVersion((v) => v + 1);
  };
  const layFlat = useLayFlatExport();
  const scanShare = useIncludeScansInShare();
  const showPreserveToggle = isFeatureEnabled('preservePrintAssembly');
  const preserveAssemblyExport = showPreserveToggle ? layFlat.preserveAssemblyExport : false;
  const docId = useSyncExternalStore(runtime.store.subscribe, () => runtime.store.getDocument().id);
  const hasReferenceScans = useSyncExternalStore(
    runtime.store.subscribe,
    () => getScanNodes(runtime.store.getDocument()).length > 0,
  );
  const customShareEntry = useSyncExternalStore(subscribeCustomShareSheet, getCustomShareSheet);
  const schemaWarning = useSchemaMigrationWarning(runtime, docId);
  const lists = useFileLists(runtime, docId, listVersion);
  const storageUsageTag = useStorageUsageTag(isFeatureEnabled('storageDiagnosticsPanel'));
  const share = useShareSheetPrep({
    runtime,
    shareSheetTarget: modal.shareSheetTarget,
    setShareSheetTarget: modal.setShareSheetTarget,
    layFlatExport: layFlat.layFlatExport,
    preserveAssemblyExport,
    includeReferenceScans: scanShare.includeScansInShare,
    docId,
    svgShareBridgeRef,
  });
  const run = useRunToast(showToast);
  const onImageFileChange = useImagePickerBridge(runtime, imageInputRef, showToast, run);
  const onFileChange = useProjectImportHandler(runtime, showToast);
  const import3dDialog = useImport3dDialog(runtime, showToast, onEnterPartMode);
  return buildFilesWorkspaceProps({
    runtime,
    showToast,
    clearToast,
    run,
    bumpListVersion,
    inputRef,
    imageInputRef,
    modal,
    lists,
    errorReportCount,
    storageUsageTag,
    schemaWarning,
    layFlat,
    showPreserveToggle,
    preserveAssemblyExport,
    hasReferenceScans,
    scanShare,
    import3dDialog,
    share,
    customShareEntry,
    onFileChange,
    onImageFileChange,
    svgShareBridgeRef,
  });
}
