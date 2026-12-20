import {
  getImageNodes,
  getMeshBodies,
  getScanNodes,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import { meshFromTessellation, parseStl, parseThreeMf, type ProjectStorage } from '@3da/io';
import { clearImageRegistry } from '../images/imageRegistry';
import { clearScanRegistry, reloadProjectScans } from '../scanMode/scanRegistry';
import { clearMeshRegistry, reloadProjectMeshes } from '../meshMode/meshRegistry';
import type { AppRuntime } from '../runtime';
import { setImportedBodies, type ImportedBodyRecord } from './importRegistry';

/** Loads one stored STL, 3MF, STEP, or IGES attachment into an `ImportedBodyRecord`. */
export async function loadImportedRecordFromBytes(
  runtime: AppRuntime,
  doc: ProjectDocument,
  bodyId: NodeId,
  ext: string,
  fileName: string,
  data: Uint8Array,
): Promise<ImportedBodyRecord | null> {
  if (doc.nodes[bodyId]?.kind !== 'body') return null;
  if (ext === 'stl' || ext === '3mf') {
    const mesh = ext === '3mf' ? parseThreeMf(data) : parseStl(data);
    return { bodyId, format: ext, fileName, mesh, sourceBytes: data };
  }
  if (ext === 'step' || ext === 'iges') {
    const handle = runtime.model.kernelHandle;
    await handle.init();
    if (handle.getStatus() !== 'ready') return null;
    const res =
      ext === 'step'
        ? await handle.kernel.importStep({ bytes: data, fileName }, { lane: 'job' })
        : await handle.kernel.importIges({ bytes: data, fileName }, { lane: 'job' });
    const first = res.shapes[0];
    if (!first) return null;
    const tess = await handle.kernel.tessellate({
      handleId: first.handleId,
      quality: 'standard',
    });
    return {
      bodyId,
      format: ext,
      fileName,
      mesh: meshFromTessellation(tess.mesh.positionsMm, tess.mesh.indices),
      sourceBytes: data,
      kernelHandleId: first.handleId,
      kernelMesh: tess.mesh,
    };
  }
  return null;
}

/** Parses stored STL/3MF/STEP/IGES attachments into imported body records for an opened document. */
export async function reloadMeshAttachments(
  runtime: AppRuntime,
  doc: ProjectDocument,
  meshNames: readonly string[],
): Promise<void> {
  const next: ImportedBodyRecord[] = [];
  for (const name of meshNames) {
    const bytes = await runtime.storage.readAttachment(doc.id, name);
    if (!bytes) continue;
    const bodyId = name.split('.')[0] as NodeId;
    const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
    const record = await loadImportedRecordFromBytes(runtime, doc, bodyId, ext, name, bytes);
    if (record) next.push(record);
  }
  setImportedBodies(next);
}

/** Reloads imported STEP/IGES/STL/3MF attachments when a project opens with imported bodies. */
export function reloadImportedBodiesForDoc(runtime: AppRuntime, doc: ProjectDocument): void {
  const hasImportedBody = Object.values(doc.nodes).some(
    (node) => node.kind === 'body' && node.sourceFeatureId === null && !node.meshRef,
  );
  if (!hasImportedBody) {
    setImportedBodies([]);
    return;
  }
  void runtime.storage.listAttachments(doc.id).then(async (names) => {
    const importNames = names.filter((name) => {
      const bodyId = name.split('.')[0] as NodeId;
      const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
      return (
        (ext === 'stl' || ext === '3mf' || ext === 'step' || ext === 'iges') &&
        doc.nodes[bodyId]?.kind === 'body'
      );
    });
    if (importNames.length === 0) {
      setImportedBodies([]);
      return;
    }
    await reloadMeshAttachments(runtime, doc, importNames);
  });
}

/** Syncs image, scan, mesh, and imported body registries when a project opens or resets. */
export function syncOpenedProjectAssets(
  runtime: AppRuntime | null,
  storage: ProjectStorage,
  doc: ProjectDocument,
): void {
  if (getImageNodes(doc).length > 0) {
    void import('../images/imageTransfer').then((mod) => mod.reloadProjectImages(storage, doc));
  } else clearImageRegistry();
  if (getScanNodes(doc).length > 0) void reloadProjectScans(storage, doc);
  else clearScanRegistry();
  if (getMeshBodies(doc).length > 0) void reloadProjectMeshes(storage, doc);
  else clearMeshRegistry();
  if (runtime) reloadImportedBodiesForDoc(runtime, doc);
  else setImportedBodies([]);
}
