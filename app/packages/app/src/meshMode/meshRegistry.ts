import { getMeshBodies, meshAttachmentPath, type ProjectDocument } from '@3da/core';
import type { ProjectStorage } from '@3da/io';
import {
  createMeshBinaryStore,
  decodeMesh,
  encodeMesh,
  exportMeshAttachments,
  type MeshBinaryStore,
  type PolygonMesh,
} from '@3da/mesh';

/** Live mesh payloads of the open project; heavy arrays stay here, outside the document and undo patches. */
const store: MeshBinaryStore = createMeshBinaryStore();
const listeners = new Set<() => void>();
let revision = 0;

function notify(): void {
  revision += 1;
  for (const listener of [...listeners]) listener();
}

export function getMeshRegistryRevision(): number {
  return revision;
}

export function subscribeMeshes(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getMeshStore(revisionKey?: number): MeshBinaryStore {
  if (revisionKey !== undefined && revisionKey < -1) return store;
  return store;
}

export function clearMeshRegistry(): void {
  if (store.size() === 0) return;
  store.clear();
  notify();
}

/** Encodes the current version of each mesh body as `meshes/<id>.bin` attachments for saving. */
export function getLiveMeshAttachments(doc: ProjectDocument): Readonly<Record<string, Uint8Array>> {
  return exportMeshAttachments(doc, store);
}

/** Stores a new mesh version in memory and writes its payload next to the project. */
export async function persistMeshVersion(
  storage: ProjectStorage,
  projectId: string,
  ref: { readonly id: string; readonly version: number },
  mesh: PolygonMesh,
): Promise<void> {
  store.put(ref, mesh);
  notify();
  await storage.writeAttachment(projectId, meshAttachmentPath(ref.id), encodeMesh(mesh));
}

/**
 * Reloads the mesh payloads of an opened project from storage. Missing or corrupt payloads are
 * skipped and their body ids returned, so the app can warn instead of crashing.
 */
export async function reloadProjectMeshes(
  storage: ProjectStorage,
  doc: ProjectDocument,
): Promise<readonly string[]> {
  const bodies = getMeshBodies(doc);
  store.clear();
  const failed: string[] = [];
  for (const body of bodies) {
    const ref = body.meshRef;
    if (!ref) continue;
    try {
      const bytes = await storage.readAttachment(doc.id, meshAttachmentPath(ref.id));
      if (!bytes) throw new Error('missing');
      store.put(ref, decodeMesh(bytes));
    } catch {
      failed.push(body.id);
    }
  }
  notify();
  return failed;
}
