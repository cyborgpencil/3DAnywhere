import { CURRENT_SCHEMA_VERSION, type NodeId, type ProjectDocument } from '@3da/core';
import type { IndexStoreBackend, ProjectIndexEntry, ProjectMeta, RawFileBackend } from './types';

/** `projects/<id>/thumbnail.webp.b64`: WebP bytes as base64 text (the file backend is text only). */
export const THUMBNAIL_FILE_NAME = 'thumbnail.webp.b64';

/** Thumbnails stay small (about 320 px wide); anything bigger is refused. */
export const THUMBNAIL_MAX_BYTES = 200_000;

export function projectMetaPath(projectId: NodeId): string {
  return `projects/${projectId}/meta.json`;
}

export function projectThumbnailPath(projectId: NodeId): string {
  return `projects/${projectId}/${THUMBNAIL_FILE_NAME}`;
}

/** The storage path shown to the user for a project kept in browser storage. */
export function defaultProjectLocation(projectId: NodeId): string {
  return `Browser storage/projects/${projectId}/`;
}

/** Index entry after a write: new fields are filled in once and then kept. */
export function nextIndexEntry(
  existing: ProjectIndexEntry | null,
  doc: ProjectDocument,
  at: number,
  kind: 'edit' | 'open',
): ProjectIndexEntry {
  const firstSeen = existing?.createdAt ?? existing?.lastOpenedAt ?? at;
  const updatedAt = kind === 'edit' ? at : (existing?.updatedAt ?? existing?.lastOpenedAt ?? at);
  return {
    id: doc.id,
    name: doc.name,
    lastOpenedAt: at,
    lastExportedAt: existing?.lastExportedAt ?? null,
    createdAt: firstSeen,
    updatedAt,
    location: existing?.location ?? defaultProjectLocation(doc.id),
    schemaVersion: doc.schemaVersion,
    thumbnailAt: existing?.thumbnailAt ?? null,
  };
}

/** The meta.json content for an index entry (fills defaults for entries from older versions). */
export function toProjectMeta(
  entry: ProjectIndexEntry,
  fallbackSchemaVersion: number,
): ProjectMeta {
  return {
    id: entry.id,
    name: entry.name,
    location: entry.location ?? defaultProjectLocation(entry.id),
    createdAt: entry.createdAt ?? entry.lastOpenedAt,
    updatedAt: entry.updatedAt ?? entry.lastOpenedAt,
    lastOpenedAt: entry.lastOpenedAt,
    thumbnail: entry.thumbnailAt != null ? THUMBNAIL_FILE_NAME : null,
    schemaVersion: entry.schemaVersion ?? fallbackSchemaVersion,
  };
}

/**
 * Writes meta.json next to the project (temp sibling, then replace). It is a convenience copy of
 * the index entry, so a failure is ignored: the index stays the source the Project Screen reads.
 */
export async function writeProjectMetaFile(
  deps: { readonly files: RawFileBackend; readonly nextNonce: () => string },
  entry: ProjectIndexEntry,
  fallbackSchemaVersion: number,
): Promise<void> {
  const target = projectMetaPath(entry.id);
  const temp = `${target}.tmp-${deps.nextNonce()}`;
  try {
    await deps.files.writeText(temp, JSON.stringify(toProjectMeta(entry, fallbackSchemaVersion)));
    await deps.files.replace(temp, target);
  } catch {
    await deps.files.remove(temp).catch(() => undefined);
  }
}

export type IndexWriteDeps = {
  readonly files: RawFileBackend;
  readonly index: IndexStoreBackend;
  readonly nextNonce: () => string;
};

/**
 * Updates the project's index entry (and the launch target) and refreshes meta.json. `kind` is
 * 'edit' for saves and snapshots (moves updatedAt) and 'open' for launches (does not).
 */
export async function upsertProjectIndex(
  deps: IndexWriteDeps,
  doc: ProjectDocument,
  at: number,
  kind: 'edit' | 'open' = 'edit',
): Promise<void> {
  const existing = await deps.index.getProject(doc.id);
  const entry = nextIndexEntry(existing, doc, at, kind);
  await deps.index.putProject(entry);
  const meta = await deps.index.getMeta();
  if (meta.lastOpenedProjectId !== doc.id) {
    await deps.index.setMeta({ ...meta, lastOpenedProjectId: doc.id });
  }
  await writeProjectMetaFile(deps, entry, CURRENT_SCHEMA_VERSION);
}
export function bytesToBase64Text(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64TextToBytes(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
