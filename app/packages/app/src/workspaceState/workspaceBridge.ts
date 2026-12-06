import type { NodeId, ProjectWorkspace, Unsubscribe } from '@3da/core';
import { createWorkspaceAutosave, type ProjectStorage, type WorkspaceAutosave } from '@3da/io';

export type PendingWorkspaceRestore = {
  readonly docId: NodeId;
  readonly workspace: ProjectWorkspace;
};

export type SchemaMigrationNotice = {
  readonly docId: NodeId;
  readonly fromSchema: number;
};

/**
 * Connects storage to the React screen state for the schema 2 workspace section: the screen
 * registers how to capture its state, and opening a project queues the saved workspace for the
 * screen to apply. While a restore is queued nothing is saved, so the old screen state never
 * overwrites the opened project's saved workspace.
 */
export type WorkspaceBridge = {
  readonly setCapture: (capture: (() => ProjectWorkspace) | null) => void;
  /** The open project's current workspace (null when the screen is not mounted). */
  readonly capture: (docId: NodeId) => ProjectWorkspace | null;
  readonly requestRestore: (docId: NodeId, workspace: ProjectWorkspace | null) => void;
  readonly getPending: () => PendingWorkspaceRestore | null;
  readonly clearPending: () => void;
  readonly setSchemaMigrationNotice: (docId: NodeId, fromSchema: number | null) => void;
  readonly getSchemaMigrationNotice: () => SchemaMigrationNotice | null;
  readonly dismissSchemaMigrationNotice: (docId?: NodeId) => void;
  readonly subscribe: (listener: () => void) => Unsubscribe;
  /** The screen reports each changed workspace; saved after the autosave debounce. */
  readonly report: (docId: NodeId, workspace: ProjectWorkspace) => void;
  readonly flush: () => Promise<void>;
  readonly autosave: WorkspaceAutosave;
};

export function createWorkspaceBridge(
  storage: ProjectStorage,
  getDocId: () => NodeId,
  debounceMs?: number,
): WorkspaceBridge {
  let captureFn: (() => ProjectWorkspace) | null = null;
  let pending: PendingWorkspaceRestore | null = null;
  let schemaNotice: SchemaMigrationNotice | null = null;
  const listeners = new Set<() => void>();
  const autosave = createWorkspaceAutosave({ storage, debounceMs });
  const notify = (): void => {
    for (const listener of [...listeners]) listener();
  };
  const bridge: WorkspaceBridge = {
    setCapture: (capture) => {
      captureFn = capture;
    },
    capture: (docId) => {
      if (pending?.docId === docId) return pending.workspace;
      return captureFn !== null && getDocId() === docId ? captureFn() : null;
    },
    requestRestore: (docId, workspace) => {
      autosave.cancel();
      pending = workspace ? { docId, workspace } : null;
      if (schemaNotice !== null && schemaNotice.docId !== docId) schemaNotice = null;
      notify();
    },
    getPending: () => pending,
    clearPending: () => {
      if (pending === null) return;
      pending = null;
      notify();
    },
    setSchemaMigrationNotice: (docId, fromSchema) => {
      schemaNotice = fromSchema !== null ? { docId, fromSchema } : null;
      notify();
    },
    getSchemaMigrationNotice: () => schemaNotice,
    dismissSchemaMigrationNotice: (docId) => {
      if (schemaNotice === null) return;
      if (docId !== undefined && schemaNotice.docId !== docId) return;
      schemaNotice = null;
      notify();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    report: (docId, workspace) => {
      if (pending !== null || getDocId() !== docId) return;
      autosave.update(docId, workspace);
    },
    flush: () => autosave.flush(),
    autosave,
  };
  storage.setWorkspaceSource((projectId) => bridge.capture(projectId));
  return bridge;
}
