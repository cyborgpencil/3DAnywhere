import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type ReactElement,
} from 'react';
import { CURRENT_SCHEMA_VERSION, isFeatureEnabled } from '@3da/core';
import type { FileActionsMenuProps, FileMenuProject, FileMenuSnapshot } from '@3da/ui';
import { getAppDiagnosticsLogger, type ProjectIndexEntry, type SnapshotMeta } from '@3da/io';
import { openDiagnosticsModal, reportCorruptFileError } from '../errors/errorsBus';
import { openStorageDiagnosticsModal } from '../settings/settingsBus';
import { importImageBytes } from '../images/imageTransfer';
import {
  consumeOpenPlaceAfterImport,
  registerImageUiHandlers,
  triggerOpenPlaceImage,
} from '../images/imageUiBridge';
import { loadProjectImagesFeature } from '../images/projectImagesLoader';
import type { AppRuntime } from '../runtime';
import { FileCommandsChrome } from './FileCommandsChrome';
import { buildFileChromeProps } from './fileChromeProps';
import { buildFileMenu } from './fileMenuBuilder';
import { loadFileTransfer, requireFileTransfer } from './fileTransferLoader';
import type { ShowToast } from './projectFileActions';

export type ProjectFilesWorkspace = {
  readonly fileMenu: FileActionsMenuProps;
  readonly chrome: ReactElement;
};

function formatSnapshotLabel(meta: SnapshotMeta): string {
  const time = new Date(meta.createdAt).toLocaleString();
  return meta.label ?? `Snapshot ${String(meta.sequence)} · ${time}`;
}

function asErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return 'The file operation failed.';
}

function useFileLists(runtime: AppRuntime, projectId: string, tick: boolean) {
  const [recent, setRecent] = useState<readonly FileMenuProject[]>([]);
  const [snapshots, setSnapshots] = useState<readonly FileMenuSnapshot[]>([]);
  useEffect(() => {
    void Promise.all([
      runtime.storage.listProjects(),
      runtime.storage.listSnapshots(projectId),
    ]).then(([projects, snap]) => {
      setRecent(
        [...projects]
          .sort((a: ProjectIndexEntry, b: ProjectIndexEntry) => b.lastOpenedAt - a.lastOpenedAt)
          .slice(0, 5)
          .map((entry) => ({ id: entry.id, name: entry.name })),
      );
      setSnapshots(
        [...snap]
          .reverse()
          .slice(0, 10)
          .map((meta) => ({
            id: meta.id,
            label: formatSnapshotLabel(meta),
          })),
      );
    });
  }, [runtime, projectId, tick]);
  return { recent, snapshots };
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
          run(async () => {
            const buffer = await file.arrayBuffer();
            const imageId = await importImageBytes(
              runtime,
              file.name,
              new Uint8Array(buffer),
              showToast,
            );
            if (
              imageId &&
              (consumeOpenPlaceAfterImport() || runtime.store.getDocument().activeSketchId === null)
            ) {
              triggerOpenPlaceImage(imageId);
            }
          }, 'Image import failed.');
        },
      }),
    [runtime, imageInputRef, showToast, run],
  );
  return (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) {
      run(async () => {
        const buffer = await file.arrayBuffer();
        const imageId = await importImageBytes(
          runtime,
          file.name,
          new Uint8Array(buffer),
          showToast,
        );
        if (
          imageId &&
          (consumeOpenPlaceAfterImport() || runtime.store.getDocument().activeSketchId === null)
        ) {
          triggerOpenPlaceImage(imageId);
        }
      }, 'Image import failed.');
    }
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

/** Owns the Settings/Files menu file commands, hidden file input, and confirm dialogs. */
export function useProjectFiles(
  runtime: AppRuntime,
  showToast: ShowToast,
  clearToast?: () => void,
): ProjectFilesWorkspace {
  const inputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [restoreId, setRestoreId] = useState<string | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const docId = runtime.store.getDocument().id;
  const schemaWarning = useSchemaMigrationWarning(runtime, docId);
  const lists = useFileLists(runtime, docId, renameOpen || deleteOpen);
  const storageUsageTag = useStorageUsageTag(isFeatureEnabled('storageDiagnosticsPanel'));
  const run = (work: () => Promise<void>, fallback: string): void => {
    void work().catch((error: unknown) => {
      showToast(asErrorMessage(error) || fallback, 'warn');
    });
  };
  const onImageFileChange = useImagePickerBridge(runtime, imageInputRef, showToast, run);
  const onFileChange = useProjectImportHandler(runtime, showToast);
  const fileMenu = buildFileMenu({
    runtime,
    showToast,
    clearToast,
    run,
    recent: lists.recent,
    snapshots: lists.snapshots,
    onOpenImport: () => {
      void loadFileTransfer().catch(() => undefined);
      inputRef.current?.click();
    },
    onImportImage: () => {
      void loadProjectImagesFeature().catch(() => undefined);
      imageInputRef.current?.click();
    },
    onRenameProject: () => {
      setRenameValue(runtime.store.getDocument().name);
      setRenameOpen(true);
    },
    onDeleteProject: () => {
      setDeleteOpen(true);
    },
    onRestoreSnapshot: setRestoreId,
    onAbout: () => {
      setAboutOpen(true);
    },
    onDiagnostics: openDiagnosticsModal,
    onStorageDiagnostics: openStorageDiagnosticsModal,
    storageUsageTag,
    schemaWarning,
  });
  const chrome = (
    <FileCommandsChrome
      {...buildFileChromeProps({
        inputRef,
        onFileChange,
        imageInputRef,
        onImageFileChange,
        renameOpen,
        renameValue,
        setRenameOpen,
        setRenameValue,
        deleteOpen,
        setDeleteOpen,
        restoreId,
        setRestoreId,
        runtime,
        showToast,
        run,
        aboutOpen,
        setAboutOpen,
      })}
    />
  );
  return { fileMenu, chrome };
}
