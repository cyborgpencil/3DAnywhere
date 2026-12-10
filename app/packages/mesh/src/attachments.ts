import { getMeshBodies, meshAttachmentPath, type MeshRef, type ProjectDocument } from '@3da/core';
import { decodeMesh, encodeMesh } from './binaryCodec';
import type { MeshBinaryStore } from './store';

/** Encodes the current version of every mesh body as `meshes/<id>.bin` attachments for saving. */
export function exportMeshAttachments(
  doc: ProjectDocument,
  store: MeshBinaryStore,
): Readonly<Record<string, Uint8Array>> {
  const out: Record<string, Uint8Array> = {};
  for (const body of getMeshBodies(doc)) {
    const ref = body.meshRef;
    if (!ref) continue;
    const mesh = store.get(ref);
    if (mesh) out[meshAttachmentPath(ref.id)] = encodeMesh(mesh);
  }
  return out;
}

/**
 * Loads mesh payloads of an opened project into the store. A payload that is missing or corrupt is
 * skipped and its body id is returned, so the app can show a repair message instead of crashing.
 */
export function importMeshAttachments(
  doc: ProjectDocument,
  attachments: Readonly<Record<string, Uint8Array>>,
  store: MeshBinaryStore,
): readonly string[] {
  const failed: string[] = [];
  store.clear();
  for (const body of getMeshBodies(doc)) {
    const ref: MeshRef | undefined = body.meshRef;
    if (!ref) continue;
    const bytes = attachments[meshAttachmentPath(ref.id)];
    try {
      if (!bytes) throw new Error('missing');
      store.put(ref, decodeMesh(bytes));
    } catch {
      failed.push(body.id);
    }
  }
  return failed;
}
