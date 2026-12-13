import { CURRENT_SCHEMA_VERSION, type NodeId, type ProjectDocument } from '@3da/core';
import {
  THUMBNAIL_MAX_BYTES,
  base64TextToBytes,
  bytesToBase64Text,
  nextIndexEntry,
  projectMetaPath,
  projectThumbnailPath,
  writeProjectMetaFile,
} from './projectMeta';
import type {
  IndexStoreBackend,
  RawFileBackend,
  SnapshotManifest,
  StorageWriteOperation,
  StoredProjectFile,
} from './types';

export type ProjectAdminDeps = {
  readonly files: RawFileBackend;
  readonly index: IndexStoreBackend;
  readonly now: () => number;
  readonly nextNonce: () => string;
  readonly runWrite: <T>(
    projectId: NodeId | null,
    operation: StorageWriteOperation,
    work: () => Promise<T>,
  ) => Promise<T>;
};

function importsDir(projectId: NodeId): string {
  return `projects/${projectId}/imports`;
}

function imagesDir(projectId: NodeId): string {
  return `projects/${projectId}/images`;
}

function attachmentPath(projectId: NodeId, name: string): string {
  const normalized = name.replaceAll('\\', '/');
  const fileName = normalized.split('/').pop() ?? name;
  if (normalized.startsWith('images/')) {
    return `${imagesDir(projectId)}/${fileName}`;
  }
  return `${importsDir(projectId)}/${fileName}`;
}

async function removeDirFiles(files: RawFileBackend, dirPath: string): Promise<void> {
  const names = await files.list(dirPath);
  for (const name of names) {
    await files.remove(`${dirPath}/${name}`);
  }
}

async function purgeSnapshotsDir(files: RawFileBackend, projectId: NodeId): Promise<void> {
  const snapshotsDir = `projects/${projectId}/snapshots`;
  const manifestPath = `${snapshotsDir}/manifest.json`;
  const manifestRaw = await files.readText(manifestPath);
  if (manifestRaw) {
    try {
      const manifest = JSON.parse(manifestRaw) as SnapshotManifest;
      for (const snapshot of manifest.snapshots) {
        await files.remove(`${snapshotsDir}/${snapshot.id}.json`).catch(() => undefined);
      }
    } catch {
      // Corrupt manifest JSON still gets cleaned up by removeDirFiles below.
    }
    await files.remove(manifestPath).catch(() => undefined);
  }
  await removeDirFiles(files, snapshotsDir);
}

async function writeTextAtomicAdmin(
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

/**
 * Overwrites a stored project cleanly: purges all prior snapshots (resetting sequence to 1),
 * clears stale workspace/thumbnail (and foreign attachments when requested), and writes `doc`
 * with `acknowledgedSequence: 0` so prior history can never resurrect on reload.
 */
export async function overwriteStoredProject(
  deps: ProjectAdminDeps,
  doc: ProjectDocument,
  options?: { readonly clearAttachments?: boolean | undefined },
): Promise<StoredProjectFile> {
  return deps.runWrite(doc.id, 'save-project', async () => {
    await purgeSnapshotsDir(deps.files, doc.id);
    if (options?.clearAttachments === true) {
      await removeDirFiles(deps.files, importsDir(doc.id));
      await removeDirFiles(deps.files, imagesDir(doc.id));
    }
    await deps.files.remove(`projects/${doc.id}/workspace.json`).catch(() => undefined);
    await deps.files.remove(projectThumbnailPath(doc.id)).catch(() => undefined);

    const emptyManifest: SnapshotManifest = { nextSequence: 1, snapshots: [] };
    await writeTextAtomicAdmin(
      deps.files,
      `projects/${doc.id}/snapshots/manifest.json`,
      JSON.stringify(emptyManifest),
      deps.nextNonce(),
    );

    const savedAt = deps.now();
    const record: StoredProjectFile = {
      projectId: doc.id,
      savedAt,
      acknowledgedSequence: 0,
      document: doc,
    };
    await writeTextAtomicAdmin(
      deps.files,
      `projects/${doc.id}/project.json`,
      JSON.stringify(record),
      deps.nextNonce(),
    );

    const existing = await deps.index.getProject(doc.id);
    const entry = { ...nextIndexEntry(existing, doc, savedAt, 'edit'), thumbnailAt: null };
    await deps.index.putProject(entry);
    const meta = await deps.index.getMeta();
    if (meta.lastOpenedProjectId !== doc.id) {
      await deps.index.setMeta({ ...meta, lastOpenedProjectId: doc.id });
    }
    await writeProjectMetaFile(deps, entry, CURRENT_SCHEMA_VERSION);
    return record;
  });
}

/** Deletes a stored project, its snapshots, attachments, and index entry. */
export async function deleteStoredProject(
  deps: ProjectAdminDeps,
  projectId: NodeId,
): Promise<void> {
  await deps.runWrite(projectId, 'delete-project', async () => {
    const manifestRaw = await deps.files.readText(`projects/${projectId}/snapshots/manifest.json`);
    if (manifestRaw) {
      const manifest = JSON.parse(manifestRaw) as SnapshotManifest;
      for (const snapshot of manifest.snapshots) {
        await deps.files.remove(`projects/${projectId}/snapshots/${snapshot.id}.json`);
      }
      await deps.files.remove(`projects/${projectId}/snapshots/manifest.json`);
    }
    await removeDirFiles(deps.files, importsDir(projectId));
    await removeDirFiles(deps.files, imagesDir(projectId));
    await deps.files.remove(`projects/${projectId}/project.json`);
    await deps.files.remove(`projects/${projectId}/workspace.json`).catch(() => undefined);
    await deps.files.remove(projectMetaPath(projectId)).catch(() => undefined);
    await deps.files.remove(projectThumbnailPath(projectId)).catch(() => undefined);
    await deps.index.deleteProject(projectId);
    const meta = await deps.index.getMeta();
    if (meta.lastOpenedProjectId === projectId) {
      await deps.index.setMeta({ ...meta, lastOpenedProjectId: null });
    }
  });
}

/** Records that the user exported a durable copy of the project. */
export async function markProjectExported(
  deps: ProjectAdminDeps,
  projectId: NodeId,
  exportedAt?: number,
): Promise<void> {
  await deps.runWrite(projectId, 'mark-exported', async () => {
    const entry = await deps.index.getProject(projectId);
    if (!entry) {
      return;
    }
    await deps.index.putProject({ ...entry, lastExportedAt: exportedAt ?? deps.now() });
  });
}

/** Writes an import attachment next to the stored project (base64 text in OPFS). */
export async function writeProjectAttachment(
  deps: ProjectAdminDeps,
  projectId: NodeId,
  name: string,
  bytes: Uint8Array,
): Promise<void> {
  await deps.runWrite(projectId, 'write-attachment', async () => {
    const targetPath = attachmentPath(projectId, name);
    const tempPath = `${targetPath}.tmp-${deps.nextNonce()}`;
    try {
      await deps.files.writeText(tempPath, bytesToBase64Text(bytes));
      await deps.files.replace(tempPath, targetPath);
    } catch (error) {
      await deps.files.remove(tempPath).catch(() => undefined);
      throw error;
    }
  });
}

/** Reads an import attachment, or null if it is missing. */
export async function readProjectAttachment(
  deps: ProjectAdminDeps,
  projectId: NodeId,
  name: string,
): Promise<Uint8Array | null> {
  const raw = await deps.files.readText(attachmentPath(projectId, name));
  if (raw === null) {
    return null;
  }
  return base64TextToBytes(raw);
}

/** Lists attachment file names stored under the project imports and images folders. */
export async function listProjectAttachments(
  deps: ProjectAdminDeps,
  projectId: NodeId,
): Promise<readonly string[]> {
  const [importsList, imagesList] = await Promise.all([
    deps.files.list(importsDir(projectId)),
    deps.files.list(imagesDir(projectId)),
  ]);
  return [...importsList, ...imagesList.map((name) => `images/${name}`)];
}

/** Makes the project the launch target and stamps its last-opened time (no-op if it is not stored). */
export async function markProjectOpened(deps: ProjectAdminDeps, projectId: NodeId): Promise<void> {
  await deps.runWrite(projectId, 'mark-opened', async () => {
    const entry = await deps.index.getProject(projectId);
    if (!entry) {
      return;
    }
    const next = { ...entry, lastOpenedAt: deps.now() };
    await deps.index.putProject(next);
    const meta = await deps.index.getMeta();
    if (meta.lastOpenedProjectId !== projectId) {
      await deps.index.setMeta({ ...meta, lastOpenedProjectId: projectId });
    }
    await writeProjectMetaFile(deps, next, CURRENT_SCHEMA_VERSION);
  });
}

/** Stores the project thumbnail (WebP bytes as base64 text) and refreshes meta.json. */
export async function writeProjectThumbnail(
  deps: ProjectAdminDeps,
  projectId: NodeId,
  bytes: Uint8Array,
): Promise<void> {
  if (bytes.length === 0 || bytes.length > THUMBNAIL_MAX_BYTES) {
    throw new RangeError('Thumbnail must be between 1 byte and 200 KB.');
  }
  await deps.runWrite(projectId, 'write-thumbnail', async () => {
    const entry = await deps.index.getProject(projectId);
    if (!entry) {
      return;
    }
    const target = projectThumbnailPath(projectId);
    const temp = `${target}.tmp-${deps.nextNonce()}`;
    try {
      await deps.files.writeText(temp, bytesToBase64Text(bytes));
      await deps.files.replace(temp, target);
    } catch (error) {
      await deps.files.remove(temp).catch(() => undefined);
      throw error;
    }
    const next = { ...entry, thumbnailAt: deps.now() };
    await deps.index.putProject(next);
    await writeProjectMetaFile(deps, next, CURRENT_SCHEMA_VERSION);
  });
}

/** Reads the project thumbnail bytes, or null when there is none or it cannot be decoded. */
export async function readProjectThumbnail(
  deps: Pick<ProjectAdminDeps, 'files'>,
  projectId: NodeId,
): Promise<Uint8Array | null> {
  try {
    const raw = await deps.files.readText(projectThumbnailPath(projectId));
    return raw === null || raw.length === 0 ? null : base64TextToBytes(raw);
  } catch {
    return null;
  }
}
