import { CURRENT_SCHEMA_VERSION, type NodeId, type ProjectDocument } from '@3da/core';
import { migrateDocument, needsMigration } from '../project/migrations';
import { createIndexedDbIndexBackend, isIndexedDbSupported } from './indexedDbIndex';
import { createMemoryFileBackend, createMemoryIndexBackend } from './memoryBackend';
import { createOpfsFileBackend, isOpfsSupported } from './opfsBackend';
import { createBrowserStoragePersistence, createMemoryStoragePersistence } from './persistence';
import {
  MAX_SNAPSHOTS_PER_PROJECT,
  StorageQuotaError,
  isQuotaExceededError,
  type IndexStoreBackend,
  type LaunchResult,
  type ProjectIndexEntry,
  type ProjectStorage,
  type ProjectStorageOptions,
  type RawFileBackend,
  type SnapshotManifest,
  type SnapshotMeta,
  type SnapshotReason,
  type StorageFullEvent,
  type StorageWriteOperation,
  type StoredProjectFile,
  type StoredSnapshot,
  type WorkspaceSource,
} from './types';
import { readProjectWorkspace, writeProjectWorkspace } from './workspaceStorage';
import {
  deleteStoredProject,
  listProjectAttachments,
  markProjectExported,
  readProjectAttachment,
  writeProjectAttachment,
} from './projectAdmin';

function projectFilePath(projectId: NodeId): string {
  return `projects/${projectId}/project.json`;
}

function manifestFilePath(projectId: NodeId): string {
  return `projects/${projectId}/snapshots/manifest.json`;
}

function snapshotFilePath(projectId: NodeId, snapshotId: string): string {
  return `projects/${projectId}/snapshots/${snapshotId}.json`;
}

/** Atomically writes text by writing a temp sibling first and replacing the target. */
export async function writeTextAtomic(
  files: RawFileBackend,
  targetPath: string,
  content: string,
  nonce: string,
): Promise<void> {
  const tempPath = `${targetPath}.tmp-${nonce}`;
  try {
    await files.writeText(tempPath, content);
    await files.replace(tempPath, targetPath);
  } catch (error) {
    await files.remove(tempPath).catch(() => undefined);
    throw error;
  }
}

async function readJsonFile<T>(files: RawFileBackend, path: string): Promise<T | null> {
  const raw = await files.readText(path);
  if (raw === null) {
    return null;
  }
  return JSON.parse(raw) as T;
}

async function readManifest(files: RawFileBackend, projectId: NodeId): Promise<SnapshotManifest> {
  const parsed = await readJsonFile<SnapshotManifest>(files, manifestFilePath(projectId));
  if (!parsed) {
    return { nextSequence: 1, snapshots: [] };
  }
  const snapshots = [...parsed.snapshots].sort((a, b) => a.sequence - b.sequence);
  const highestSequence = snapshots[snapshots.length - 1]?.sequence ?? 0;
  return {
    nextSequence: Math.max(parsed.nextSequence, highestSequence + 1),
    snapshots,
  };
}

function notifyQuotaError(
  listeners: ReadonlySet<(event: StorageFullEvent) => void>,
  optionCallback: ((event: StorageFullEvent) => void) | undefined,
  projectId: NodeId | null,
  operation: StorageWriteOperation,
  error: unknown,
): never {
  const quotaError =
    error instanceof StorageQuotaError
      ? error
      : new StorageQuotaError('Browser storage is full. Export your project as a backup.', error);
  const event: StorageFullEvent = {
    projectId,
    operation,
    message: quotaError.message,
    cause: error,
  };
  optionCallback?.(event);
  for (const listener of [...listeners]) {
    listener(event);
  }
  throw quotaError;
}

async function upsertProjectIndex(
  index: IndexStoreBackend,
  doc: ProjectDocument,
  openedAt: number,
): Promise<void> {
  const existing = await index.getProject(doc.id);
  const entry: ProjectIndexEntry = {
    id: doc.id,
    name: doc.name,
    lastOpenedAt: openedAt,
    lastExportedAt: existing?.lastExportedAt ?? null,
  };
  await index.putProject(entry);
  const meta = await index.getMeta();
  if (meta.lastOpenedProjectId !== doc.id) {
    await index.setMeta({ ...meta, lastOpenedProjectId: doc.id });
  }
}

async function resolveLaunchProjectId(index: IndexStoreBackend): Promise<NodeId | null> {
  const meta = await index.getMeta();
  if (meta.lastOpenedProjectId !== null) {
    return meta.lastOpenedProjectId;
  }
  const projects = await index.listProjects();
  return projects[0]?.id ?? null;
}

type StorageContext = {
  readonly files: RawFileBackend;
  readonly index: IndexStoreBackend;
  readonly maxSnapshots: number;
  readonly now: () => number;
  readonly nextNonce: () => string;
  readonly getWorkspaceSource: () => WorkspaceSource | null;
  readonly runWrite: <T>(
    projectId: NodeId | null,
    operation: StorageWriteOperation,
    work: () => Promise<T>,
  ) => Promise<T>;
};

async function saveProjectImpl(
  ctx: StorageContext,
  doc: ProjectDocument,
): Promise<StoredProjectFile> {
  return ctx.runWrite(doc.id, 'save-project', async () => {
    await keepPreMigrationSnapshot(ctx, doc.id);
    const manifest = await readManifest(ctx.files, doc.id);
    const latestSeq = manifest.snapshots[manifest.snapshots.length - 1]?.sequence ?? 0;
    const savedAt = ctx.now();
    const record: StoredProjectFile = {
      projectId: doc.id,
      savedAt,
      acknowledgedSequence: latestSeq,
      document: doc,
    };
    await writeTextAtomic(
      ctx.files,
      projectFilePath(doc.id),
      JSON.stringify(record),
      ctx.nextNonce(),
    );
    await upsertProjectIndex(ctx.index, doc, savedAt);
    return record;
  });
}

/**
 * Before a stored project written by an older schema is overwritten, keep it as a snapshot
 * (`ARCHITECTURE.md` §14; it counts toward the 10). Returns that snapshot's sequence, or 0.
 */
async function keepPreMigrationSnapshot(ctx: StorageContext, projectId: NodeId): Promise<number> {
  const existing = await readJsonFile<StoredProjectFile>(ctx.files, projectFilePath(projectId));
  if (!existing || !needsMigration(existing.document)) return 0;
  const meta = await writeSnapshotImpl(
    ctx,
    existing.document,
    'pre-migration',
    undefined,
    `Before format ${String(CURRENT_SCHEMA_VERSION)} upgrade`,
  );
  return meta.sequence;
}

function migrateProjectFile(project: StoredProjectFile): StoredProjectFile {
  const document = migrateDocument(project.document);
  return document === project.document ? project : { ...project, document };
}

function migrateSnapshot(snapshot: StoredSnapshot): StoredSnapshot {
  const document = migrateDocument(snapshot.document);
  return document === snapshot.document ? snapshot : { ...snapshot, document };
}

async function loadProjectFile(files: RawFileBackend, projectId: NodeId) {
  const project = await readJsonFile<StoredProjectFile>(files, projectFilePath(projectId));
  return project ? migrateProjectFile(project) : null;
}

async function loadSnapshotFile(files: RawFileBackend, projectId: NodeId, snapshotId: string) {
  const snapshot = await readJsonFile<StoredSnapshot>(
    files,
    snapshotFilePath(projectId, snapshotId),
  );
  return snapshot ? migrateSnapshot(snapshot) : null;
}

async function writeSnapshotImpl(
  ctx: StorageContext,
  doc: ProjectDocument,
  reason: SnapshotReason,
  baselineDocument?: ProjectDocument,
  label?: string,
): Promise<SnapshotMeta> {
  return ctx.runWrite(doc.id, 'write-snapshot', async () => {
    const createdAt = ctx.now();
    const existingProject = await readJsonFile<StoredProjectFile>(
      ctx.files,
      projectFilePath(doc.id),
    );
    if (!existingProject) {
      const initialProject: StoredProjectFile = {
        projectId: doc.id,
        savedAt: createdAt,
        acknowledgedSequence: 0,
        document: baselineDocument ?? doc,
      };
      await writeTextAtomic(
        ctx.files,
        projectFilePath(doc.id),
        JSON.stringify(initialProject),
        ctx.nextNonce(),
      );
    }

    const manifest = await readManifest(ctx.files, doc.id);
    const sequence = manifest.nextSequence;
    const id = `snap-${String(sequence).padStart(6, '0')}-${String(createdAt)}`;
    const meta: SnapshotMeta = {
      id,
      projectId: doc.id,
      createdAt,
      sequence,
      reason,
      ...(label !== undefined ? { label } : {}),
    };
    const workspace =
      reason === 'pre-migration' ? null : (ctx.getWorkspaceSource()?.(doc.id) ?? null);
    const snapshot: StoredSnapshot = { meta, document: doc, ...(workspace ? { workspace } : {}) };
    await writeTextAtomic(
      ctx.files,
      snapshotFilePath(doc.id, id),
      JSON.stringify(snapshot),
      ctx.nextNonce(),
    );

    const combined = [...manifest.snapshots, meta];
    const excessCount = Math.max(0, combined.length - ctx.maxSnapshots);
    const evicted = excessCount > 0 ? combined.slice(0, excessCount) : [];
    const retained = excessCount > 0 ? combined.slice(excessCount) : combined;
    const nextManifest: SnapshotManifest = { nextSequence: sequence + 1, snapshots: retained };
    await writeTextAtomic(
      ctx.files,
      manifestFilePath(doc.id),
      JSON.stringify(nextManifest),
      ctx.nextNonce(),
    );
    for (const stale of evicted) {
      await ctx.files.remove(snapshotFilePath(doc.id, stale.id)).catch(() => undefined);
    }
    await upsertProjectIndex(ctx.index, doc, createdAt);
    return meta;
  });
}

async function restoreRecoveryImpl(
  ctx: StorageContext,
  projectId: NodeId,
  snapshotId: string,
): Promise<ProjectDocument> {
  return ctx.runWrite(projectId, 'restore-recovery', async () => {
    const snapshot = await readJsonFile<StoredSnapshot>(
      ctx.files,
      snapshotFilePath(projectId, snapshotId),
    );
    if (!snapshot) {
      throw new Error(`Snapshot ${snapshotId} not found for project ${projectId}`);
    }
    const document = migrateDocument(snapshot.document);
    const preMigrationSequence = await keepPreMigrationSnapshot(ctx, projectId);
    const savedAt = ctx.now();
    const record: StoredProjectFile = {
      projectId,
      savedAt,
      acknowledgedSequence: Math.max(snapshot.meta.sequence, preMigrationSequence),
      document,
    };
    await writeTextAtomic(
      ctx.files,
      projectFilePath(projectId),
      JSON.stringify(record),
      ctx.nextNonce(),
    );
    await upsertProjectIndex(ctx.index, document, savedAt);
    return document;
  });
}

async function discardRecoveryImpl(
  ctx: StorageContext,
  projectId: NodeId,
): Promise<ProjectDocument> {
  return ctx.runWrite(projectId, 'discard-recovery', async () => {
    const project = await readJsonFile<StoredProjectFile>(ctx.files, projectFilePath(projectId));
    if (!project) {
      throw new Error(`Project ${projectId} not found`);
    }
    const manifest = await readManifest(ctx.files, projectId);
    const kept = manifest.snapshots.filter((s) => s.sequence <= project.acknowledgedSequence);
    const discarded = manifest.snapshots.filter((s) => s.sequence > project.acknowledgedSequence);
    const nextManifest: SnapshotManifest = { nextSequence: manifest.nextSequence, snapshots: kept };
    await writeTextAtomic(
      ctx.files,
      manifestFilePath(projectId),
      JSON.stringify(nextManifest),
      ctx.nextNonce(),
    );
    for (const stale of discarded) {
      await ctx.files.remove(snapshotFilePath(projectId, stale.id)).catch(() => undefined);
    }
    const document = migrateDocument(project.document);
    await upsertProjectIndex(ctx.index, document, ctx.now());
    return document;
  });
}

type LaunchDeps = {
  readonly files: RawFileBackend;
  readonly index: IndexStoreBackend;
  readonly persistence: ProjectStorageOptions['persistence'];
  readonly now: () => number;
  readonly runWrite: StorageContext['runWrite'];
};

async function launchProjectImpl(deps: LaunchDeps): Promise<LaunchResult> {
  const meta = await deps.index.getMeta();
  const persisted =
    meta.persistRequestedAt === null
      ? await (async () => {
          const granted = await deps.persistence.requestPersist();
          await deps.runWrite(null, 'update-meta', () =>
            deps.index.setMeta({ ...meta, persistRequestedAt: deps.now() }),
          );
          return granted;
        })()
      : await deps.persistence.persisted();
  const targetId = await resolveLaunchProjectId(deps.index);
  if (targetId === null) {
    return { kind: 'first-launch', persisted };
  }
  const storedProject = await readJsonFile<StoredProjectFile>(
    deps.files,
    projectFilePath(targetId),
  );
  if (!storedProject) {
    return { kind: 'first-launch', persisted };
  }
  const migratedFromSchema =
    storedProject.document.schemaVersion < CURRENT_SCHEMA_VERSION
      ? storedProject.document.schemaVersion
      : null;
  const project = migrateProjectFile(storedProject);
  const manifest = await readManifest(deps.files, targetId);
  const latestMeta = manifest.snapshots[manifest.snapshots.length - 1];
  if (latestMeta && latestMeta.sequence > project.acknowledgedSequence) {
    const storedSnapshot = await readJsonFile<StoredSnapshot>(
      deps.files,
      snapshotFilePath(targetId, latestMeta.id),
    );
    if (storedSnapshot) {
      const snapshot = migrateSnapshot(storedSnapshot);
      return {
        kind: 'recovery-needed',
        persisted,
        project,
        migratedFromSchema,
        recovery: {
          projectId: project.projectId,
          projectName: project.document.name,
          acknowledgedDocument: project.document,
          acknowledgedAt: project.savedAt,
          snapshot,
        },
      };
    }
  }
  await upsertProjectIndex(deps.index, project.document, deps.now());
  return { kind: 'opened', persisted, project, migratedFromSchema };
}

/** Creates the local-first project storage service with atomic writes and 10-snapshot retention. */
export function createProjectStorage(options: ProjectStorageOptions): ProjectStorage {
  const maxSnapshots = options.maxSnapshots ?? MAX_SNAPSHOTS_PER_PROJECT;
  const now = options.now ?? Date.now;
  const quotaListeners = new Set<(event: StorageFullEvent) => void>();
  let nonceCounter = 0;
  let workspaceSource: WorkspaceSource | null = null;

  const ctx: StorageContext = {
    files: options.files,
    index: options.index,
    maxSnapshots,
    now,
    nextNonce: () => {
      nonceCounter += 1;
      return `${String(now())}-${String(nonceCounter)}`;
    },
    getWorkspaceSource: () => workspaceSource,
    runWrite: async <T>(
      projectId: NodeId | null,
      operation: StorageWriteOperation,
      work: () => Promise<T>,
    ): Promise<T> => {
      try {
        return await work();
      } catch (error) {
        if (isQuotaExceededError(error)) {
          notifyQuotaError(quotaListeners, options.onStorageFull, projectId, operation, error);
        }
        throw error;
      }
    },
  };

  return {
    persisted: () => options.persistence.persisted(),
    estimate: () => options.persistence.estimate(),
    requestPersist: () => options.persistence.requestPersist(),
    listProjects: () => options.index.listProjects(),
    getLastOpenedProjectId: () => resolveLaunchProjectId(options.index),
    loadProject: (projectId) => loadProjectFile(options.files, projectId),
    listSnapshots: async (projectId) => (await readManifest(options.files, projectId)).snapshots,
    loadSnapshot: (projectId, snapshotId) => loadSnapshotFile(options.files, projectId, snapshotId),
    saveProject: (doc) => saveProjectImpl(ctx, doc),
    writeSnapshot: (doc, reason, baselineDocument, label) =>
      writeSnapshotImpl(ctx, doc, reason, baselineDocument, label),
    launch: () =>
      launchProjectImpl({
        files: options.files,
        index: options.index,
        persistence: options.persistence,
        now,
        runWrite: ctx.runWrite,
      }),
    restoreRecovery: (projectId, snapshotId) => restoreRecoveryImpl(ctx, projectId, snapshotId),
    discardRecovery: (projectId) => discardRecoveryImpl(ctx, projectId),
    onStorageFull: (listener) => {
      quotaListeners.add(listener);
      return () => {
        quotaListeners.delete(listener);
      };
    },
    deleteProject: (projectId) => deleteStoredProject(ctx, projectId),
    markExported: (projectId, exportedAt) => markProjectExported(ctx, projectId, exportedAt),
    writeAttachment: (projectId, name, bytes) =>
      writeProjectAttachment(ctx, projectId, name, bytes),
    readAttachment: (projectId, name) => readProjectAttachment(ctx, projectId, name),
    listAttachments: (projectId) => listProjectAttachments(ctx, projectId),
    ...workspaceMethods(ctx, (source) => {
      workspaceSource = source;
    }),
  };
}

function workspaceMethods(
  ctx: StorageContext,
  setSource: (source: WorkspaceSource | null) => void,
): Pick<ProjectStorage, 'readWorkspace' | 'writeWorkspace' | 'setWorkspaceSource'> {
  return {
    readWorkspace: (projectId) => readProjectWorkspace(ctx, projectId),
    writeWorkspace: (projectId, workspace) => writeProjectWorkspace(ctx, projectId, workspace),
    setWorkspaceSource: setSource,
  };
}

/** Convenience factory creating an in-memory ProjectStorage for tests. */
export function createMemoryProjectStorage(
  overrides?: Partial<Omit<ProjectStorageOptions, 'files' | 'index' | 'persistence'>> & {
    readonly files?: RawFileBackend | undefined;
    readonly index?: IndexStoreBackend | undefined;
    readonly persistence?: ProjectStorageOptions['persistence'] | undefined;
  },
): ProjectStorage {
  return createProjectStorage({
    files: overrides?.files ?? createMemoryFileBackend(),
    index: overrides?.index ?? createMemoryIndexBackend(),
    persistence: overrides?.persistence ?? createMemoryStoragePersistence(),
    maxSnapshots: overrides?.maxSnapshots,
    now: overrides?.now,
    onStorageFull: overrides?.onStorageFull,
  });
}

/** Creates default browser ProjectStorage (OPFS + IndexedDB), falling back to memory in Node/jsdom. */
export function createDefaultProjectStorage(
  overrides?: Partial<ProjectStorageOptions>,
): ProjectStorage {
  const files =
    overrides?.files ?? (isOpfsSupported() ? createOpfsFileBackend() : createMemoryFileBackend());
  const index =
    overrides?.index ??
    (isIndexedDbSupported() ? createIndexedDbIndexBackend() : createMemoryIndexBackend());
  const persistence = overrides?.persistence ?? createBrowserStoragePersistence();

  return createProjectStorage({
    files,
    index,
    persistence,
    maxSnapshots: overrides?.maxSnapshots,
    now: overrides?.now,
    onStorageFull: overrides?.onStorageFull,
  });
}
