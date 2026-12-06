import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type ReactElement,
} from 'react';
import { CURRENT_SCHEMA_VERSION } from '@3da/core';
import type { FileActionsMenuProps, FileMenuProject, FileMenuSnapshot } from '@3da/ui';
import type { ProjectIndexEntry, SnapshotMeta } from '@3da/io';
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

/** Owns the Settings/Files menu file commands, hidden file input, and confirm dialogs. */
export function useProjectFiles(runtime: AppRuntime, showToast: ShowToast): ProjectFilesWorkspace {
  const inputRef = useRef<HTMLInputElement>(null);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [restoreId, setRestoreId] = useState<string | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const docId = runtime.store.getDocument().id;
  const schemaNotice = useSyncExternalStore(
    runtime.workspace.subscribe,
    runtime.workspace.getSchemaMigrationNotice,
  );
  const schemaWarning =
    schemaNotice && schemaNotice.docId === docId
      ? `Opened schema ${String(schemaNotice.fromSchema)} file. Saving writes schema ${String(CURRENT_SCHEMA_VERSION)}, which older apps refuse.`
      : undefined;
  const lists = useFileLists(runtime, docId, renameOpen || deleteOpen);
  const run = (work: () => Promise<void>, fallback: string): void => {
    void work().catch((error: unknown) => {
      showToast(asErrorMessage(error) || fallback, 'warn');
    });
  };
  const onFileChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) {
      run(async () => {
        const [mod, buffer] = await Promise.all([requireFileTransfer(), file.arrayBuffer()]);
        await mod.importBytes(runtime, file.name, new Uint8Array(buffer), showToast);
      }, 'Import failed.');
    }
  };
  const fileMenu = buildFileMenu({
    runtime,
    showToast,
    run,
    recent: lists.recent,
    snapshots: lists.snapshots,
    onOpenImport: () => {
      void loadFileTransfer().catch(() => undefined);
      inputRef.current?.click();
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
    schemaWarning,
  });
  const chrome = (
    <FileCommandsChrome
      {...buildFileChromeProps({
        inputRef,
        onFileChange,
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
