import type {
  DocumentStore,
  NodeId,
  ProjectDocument,
  ProjectWorkspace,
  Unsubscribe,
} from '@3da/core';

export const MAX_SNAPSHOTS_PER_PROJECT = 10;
export const DEFAULT_AUTOSAVE_DEBOUNCE_MS = 1000;

/** Error thrown when browser or test storage refuses a write due to quota limits. */
export class StorageQuotaError extends Error {
  readonly code = 'QUOTA_EXCEEDED' as const;

  constructor(
    message = 'Browser storage is full. Export your project as a backup.',
    cause?: unknown,
  ) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'StorageQuotaError';
  }
}

/** Checks whether an unknown error represents a browser or fake storage quota error. */
export function isQuotaExceededError(error: unknown): boolean {
  if (error instanceof StorageQuotaError) {
    return true;
  }
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
    return error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED';
  }
  if (typeof error === 'object' && error !== null) {
    const record = error as { readonly name?: unknown; readonly code?: unknown };
    if (record.name === 'QuotaExceededError' || record.name === 'NS_ERROR_DOM_QUOTA_REACHED') {
      return true;
    }
    if (record.code === 22 || record.code === 1014) {
      return true;
    }
  }
  return false;
}

export type StorageEstimate = {
  readonly usageBytes: number | null;
  readonly quotaBytes: number | null;
};

export type StoragePersistence = {
  readonly requestPersist: () => Promise<boolean>;
  readonly persisted: () => Promise<boolean>;
  readonly estimate: () => Promise<StorageEstimate>;
};

export type RawFileBackend = {
  readonly readText: (path: string) => Promise<string | null>;
  readonly writeText: (path: string, content: string) => Promise<void>;
  readonly replace: (tempPath: string, targetPath: string) => Promise<void>;
  readonly remove: (path: string) => Promise<void>;
  readonly list: (dirPath: string) => Promise<readonly string[]>;
};

export type ProjectIndexEntry = {
  readonly id: NodeId;
  readonly name: string;
  readonly lastOpenedAt: number;
  readonly lastExportedAt: number | null;
  /** Project Screen fields; absent on entries written before the screen existed. */
  readonly createdAt?: number | undefined;
  readonly updatedAt?: number | undefined;
  /** The storage path shown to the user (never a machine path). */
  readonly location?: string | undefined;
  readonly schemaVersion?: number | undefined;
  /** When `thumbnail.webp.b64` was last written, or null when the project has none. */
  readonly thumbnailAt?: number | null | undefined;
};

/** `projects/<id>/meta.json`: a portable copy of the index entry, refreshed on save, open and thumbnail writes. */
export type ProjectMeta = {
  readonly id: NodeId;
  readonly name: string;
  readonly location: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly lastOpenedAt: number;
  /** File name of the thumbnail next to meta.json, or null when there is none yet. */
  readonly thumbnail: string | null;
  readonly schemaVersion: number;
};

export type StorageMeta = {
  readonly lastOpenedProjectId: NodeId | null;
  readonly persistRequestedAt: number | null;
};

export type IndexStoreBackend = {
  readonly getProject: (id: NodeId) => Promise<ProjectIndexEntry | null>;
  readonly putProject: (entry: ProjectIndexEntry) => Promise<void>;
  readonly deleteProject: (id: NodeId) => Promise<void>;
  readonly listProjects: () => Promise<readonly ProjectIndexEntry[]>;
  readonly getMeta: () => Promise<StorageMeta>;
  readonly setMeta: (meta: StorageMeta) => Promise<void>;
};

export type SnapshotReason =
  | 'autosave'
  | 'visibility-hidden'
  | 'update-reload'
  | 'manual'
  | 'recovery-restore'
  | 'pre-migration';

export type SnapshotMeta = {
  readonly id: string;
  readonly projectId: NodeId;
  readonly createdAt: number;
  readonly sequence: number;
  readonly reason: SnapshotReason;
  readonly label?: string | undefined;
};

export type StoredSnapshot = {
  readonly meta: SnapshotMeta;
  readonly document: ProjectDocument;
  /** Workspace at the time of the snapshot (schema 2); absent in older snapshots. */
  readonly workspace?: ProjectWorkspace | null | undefined;
};

/** `projects/<id>/workspace.json`: the live workspace, written apart from the document. */
export type StoredWorkspaceFile = {
  readonly projectId: NodeId;
  readonly savedAt: number;
  readonly workspace: ProjectWorkspace;
};

/** Supplies the open project's current workspace so snapshots can carry it. */
export type WorkspaceSource = (projectId: NodeId) => ProjectWorkspace | null;

export type StoredProjectFile = {
  readonly projectId: NodeId;
  readonly savedAt: number;
  readonly acknowledgedSequence: number;
  readonly document: ProjectDocument;
};

export type SnapshotManifest = {
  readonly nextSequence: number;
  readonly snapshots: readonly SnapshotMeta[];
};

export type StorageWriteOperation =
  | 'save-project'
  | 'write-snapshot'
  | 'restore-recovery'
  | 'discard-recovery'
  | 'update-meta'
  | 'delete-project'
  | 'write-attachment'
  | 'write-workspace'
  | 'write-thumbnail'
  | 'mark-opened'
  | 'mark-exported';

export type StorageFullEvent = {
  readonly projectId: NodeId | null;
  readonly operation: StorageWriteOperation;
  readonly message: string;
  readonly cause: unknown;
};

export type RecoveryCandidate = {
  readonly projectId: NodeId;
  readonly projectName: string;
  readonly acknowledgedDocument: ProjectDocument;
  readonly acknowledgedAt: number;
  readonly snapshot: StoredSnapshot;
};

export type LaunchResult =
  | {
      readonly kind: 'first-launch';
      readonly persisted: boolean;
    }
  | {
      readonly kind: 'opened';
      readonly persisted: boolean;
      readonly project: StoredProjectFile;
      readonly migratedFromSchema?: number | null | undefined;
    }
  | {
      readonly kind: 'recovery-needed';
      readonly persisted: boolean;
      readonly project: StoredProjectFile;
      readonly recovery: RecoveryCandidate;
      readonly migratedFromSchema?: number | null | undefined;
    };

export type ProjectStorage = {
  readonly persisted: () => Promise<boolean>;
  readonly estimate: () => Promise<StorageEstimate>;
  readonly requestPersist: () => Promise<boolean>;
  readonly listProjects: () => Promise<readonly ProjectIndexEntry[]>;
  readonly getLastOpenedProjectId: () => Promise<NodeId | null>;
  readonly loadProject: (projectId: NodeId) => Promise<StoredProjectFile | null>;
  readonly listSnapshots: (projectId: NodeId) => Promise<readonly SnapshotMeta[]>;
  readonly loadSnapshot: (projectId: NodeId, snapshotId: string) => Promise<StoredSnapshot | null>;
  readonly saveProject: (
    doc: ProjectDocument,
    reason?: SnapshotReason,
  ) => Promise<StoredProjectFile>;
  readonly overwriteProject: (
    doc: ProjectDocument,
    options?: { readonly clearAttachments?: boolean | undefined },
  ) => Promise<StoredProjectFile>;
  readonly writeSnapshot: (
    doc: ProjectDocument,
    reason: SnapshotReason,
    baselineDocument?: ProjectDocument,
    label?: string,
  ) => Promise<SnapshotMeta>;
  readonly launch: () => Promise<LaunchResult>;
  readonly restoreRecovery: (projectId: NodeId, snapshotId: string) => Promise<ProjectDocument>;
  readonly discardRecovery: (projectId: NodeId) => Promise<ProjectDocument>;
  readonly onStorageFull: (listener: (event: StorageFullEvent) => void) => Unsubscribe;
  readonly deleteProject: (projectId: NodeId) => Promise<void>;
  readonly markExported: (projectId: NodeId, exportedAt?: number) => Promise<void>;
  /** Makes this the project the app opens at launch and stamps its last-opened time. */
  readonly markOpened: (projectId: NodeId) => Promise<void>;
  /** Stores the project's screenshot thumbnail (WebP bytes, small) and refreshes meta.json. */
  readonly writeThumbnail: (projectId: NodeId, bytes: Uint8Array) => Promise<void>;
  /** The project's thumbnail bytes, or null when none was written yet. */
  readonly readThumbnail: (projectId: NodeId) => Promise<Uint8Array | null>;
  readonly writeAttachment: (projectId: NodeId, name: string, bytes: Uint8Array) => Promise<void>;
  readonly readAttachment: (projectId: NodeId, name: string) => Promise<Uint8Array | null>;
  readonly listAttachments: (projectId: NodeId) => Promise<readonly string[]>;
  /** The project's saved workspace (null when none was saved or it is unreadable). */
  readonly readWorkspace: (projectId: NodeId) => Promise<ProjectWorkspace | null>;
  readonly writeWorkspace: (projectId: NodeId, workspace: ProjectWorkspace) => Promise<void>;
  /** Snapshots written from now on carry the workspace this source returns. */
  readonly setWorkspaceSource: (source: WorkspaceSource | null) => void;
};

export type ProjectStorageOptions = {
  readonly files: RawFileBackend;
  readonly index: IndexStoreBackend;
  readonly persistence: StoragePersistence;
  readonly maxSnapshots?: number | undefined;
  readonly now?: (() => number) | undefined;
  readonly onStorageFull?: ((event: StorageFullEvent) => void) | undefined;
};

export type VisibilityTarget = {
  readonly visibilityState: DocumentVisibilityState;
  readonly addEventListener: (type: 'visibilitychange', listener: () => void) => void;
  readonly removeEventListener: (type: 'visibilitychange', listener: () => void) => void;
};

export type AutosaveController = {
  readonly start: () => void;
  readonly stop: () => void;
  readonly flushNow: (reason?: SnapshotReason) => Promise<void>;
  readonly cancelPending: () => Promise<void>;
  readonly saveBeforeReload: () => Promise<void>;
  readonly isDirty: () => boolean;
};

export type AutosaveControllerOptions = {
  readonly store: DocumentStore;
  readonly storage: ProjectStorage;
  readonly debounceMs?: number | undefined;
  readonly visibilityTarget?: VisibilityTarget | null | undefined;
  readonly onStorageFull?: ((event: StorageFullEvent) => void) | undefined;
  readonly onError?: ((error: unknown) => void) | undefined;
};

export type LaunchStatus = 'idle' | 'loading' | 'ready' | 'recovery-needed' | 'error';

export type LaunchState = {
  readonly status: LaunchStatus;
  readonly persisted: boolean | null;
  readonly activeProjectId: NodeId | null;
  readonly recovery: RecoveryCandidate | null;
  readonly isResolvingRecovery: boolean;
  readonly recoveryError: string | null;
  readonly storageFull: StorageFullEvent | null;
};

export type LaunchController = {
  readonly getSnapshot: () => LaunchState;
  readonly subscribe: (listener: () => void) => Unsubscribe;
  readonly connect: () => void;
  readonly disconnect: () => void;
  readonly start: () => Promise<void>;
  readonly restoreRecovery: () => Promise<void>;
  readonly discardRecovery: () => Promise<void>;
  readonly dismissStorageFull: () => void;
  readonly flushAutosave: (reason?: SnapshotReason) => Promise<void>;
  readonly cancelPendingAutosave?: (() => Promise<void>) | undefined;
  readonly clearRecoveryForProject?: ((projectId: NodeId) => void) | undefined;
  readonly saveBeforeReload: () => Promise<void>;
  readonly dispose: () => void;
};

/** A stored project became the open document (launch or a recovery choice). */
export type ProjectOpenedEvent = {
  readonly document: ProjectDocument;
  readonly workspace: ProjectWorkspace | null;
  readonly migratedFromSchema?: number | null | undefined;
};

export type LaunchControllerOptions = {
  readonly store: DocumentStore;
  readonly storage: ProjectStorage;
  /** Called right after the document is replaced, with its saved workspace (schema 2). */
  readonly onProjectOpened?: ((event: ProjectOpenedEvent) => void) | undefined;
  readonly debounceMs?: number | undefined;
  readonly visibilityTarget?: VisibilityTarget | null | undefined;
};
