import {
  addNodeCommand,
  createDocument,
  renameProjectCommand,
  type BodyNode,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import {
  DEFAULT_APP_VERSION,
  detectImportKind,
  fileNameWithExtension,
  meshFromTessellation,
  packProjectArchive,
  parseStl,
  parseThreeMf,
  unpackProjectArchive,
  writeBinaryStl,
  writeThreeMf,
  type ImportedMesh,
} from '@3da/io';
import type { AppRuntime } from '../runtime';
import {
  setImportedBodies,
  upsertImportedBody,
  type ImportFormat,
  type ImportedBodyRecord,
  getImportedBodies,
} from './importRegistry';

const APP_VERSION = DEFAULT_APP_VERSION;

export type ShowToast = (text: string, tone?: 'success' | 'warn') => void;

function nextImportName(doc: ProjectDocument): string {
  const count = Object.values(doc.nodes).filter(
    (node) => node.kind === 'body' && node.sourceFeatureId === null,
  ).length;
  return `Import ${String(count + 1)}`;
}

function nextCopyName(name: string, existing: readonly string[]): string {
  const stem = name.replace(/ \(\d+\)$/, '');
  let index = 2;
  let candidate = `${stem} (${String(index)})`;
  while (existing.includes(candidate)) {
    index += 1;
    candidate = `${stem} (${String(index)})`;
  }
  return candidate;
}

function addImportedBody(
  runtime: AppRuntime,
  format: ImportFormat,
  fileName: string,
  mesh: ImportedMesh,
  sourceBytes: Uint8Array,
  kernelHandleId?: string,
): NodeId {
  const doc = runtime.store.getDocument();
  const bodyId = runtime.nextId();
  const body: BodyNode = {
    id: bodyId,
    kind: 'body',
    name: nextImportName(doc),
    parentId: doc.activeComponentId,
    visible: true,
    locked: false,
    sourceFeatureId: null,
  };
  runtime.store.dispatch(addNodeCommand(body));
  const record: ImportedBodyRecord = {
    bodyId,
    format,
    fileName,
    mesh,
    sourceBytes,
    kernelHandleId,
  };
  upsertImportedBody(record);
  void runtime.storage.writeAttachment(doc.id, `${bodyId}.${format}`, sourceBytes);
  return bodyId;
}

/** Starts a new empty project after flushing autosave for the previous one. */
export async function startNewProject(runtime: AppRuntime): Promise<void> {
  await runtime.launch.flushAutosave('manual');
  const next = createDocument({ idGenerator: runtime.nextId });
  runtime.store.replaceDocument(next, 'New project');
  setImportedBodies([]);
  await runtime.storage.saveProject(next);
}

export async function renameOpenProject(runtime: AppRuntime, name: string): Promise<void> {
  runtime.store.dispatch(renameProjectCommand(name));
  await runtime.storage.saveProject(runtime.store.getDocument());
}

export async function duplicateOpenProject(runtime: AppRuntime): Promise<void> {
  await runtime.launch.flushAutosave('manual');
  const current = runtime.store.getDocument();
  const names = (await runtime.storage.listProjects()).map((entry) => entry.name);
  const copy: ProjectDocument = {
    ...current,
    id: runtime.nextId(),
    name: nextCopyName(current.name, names),
  };
  runtime.store.replaceDocument(copy, 'Duplicate project');
  const attachments = getImportedBodies();
  setImportedBodies(attachments);
  await runtime.storage.saveProject(copy);
  for (const record of attachments) {
    await runtime.storage.writeAttachment(
      copy.id,
      `${record.bodyId}.${record.format}`,
      record.sourceBytes,
    );
  }
}

export async function deleteOpenProject(runtime: AppRuntime): Promise<void> {
  const id = runtime.store.getDocument().id;
  await runtime.storage.deleteProject(id);
  const next = createDocument({ idGenerator: runtime.nextId });
  runtime.store.replaceDocument(next, 'New project');
  setImportedBodies([]);
  await runtime.storage.saveProject(next);
}

export async function openStoredProject(runtime: AppRuntime, projectId: NodeId): Promise<void> {
  await runtime.launch.flushAutosave('manual');
  const stored = await runtime.storage.loadProject(projectId);
  if (!stored) {
    throw new Error('That project is no longer in storage.');
  }
  runtime.store.replaceDocument(stored.document, 'Open project');
  await reloadAttachments(runtime, stored.document);
}

export async function restoreSnapshot(runtime: AppRuntime, snapshotId: string): Promise<void> {
  const projectId = runtime.store.getDocument().id;
  const snapshot = await runtime.storage.loadSnapshot(projectId, snapshotId);
  if (!snapshot) {
    throw new Error('That snapshot is no longer available.');
  }
  runtime.store.replaceDocument(snapshot.document, 'Restore snapshot');
  await runtime.storage.saveProject(snapshot.document);
  await reloadAttachments(runtime, snapshot.document);
}

async function reloadAttachments(runtime: AppRuntime, doc: ProjectDocument): Promise<void> {
  const names = await runtime.storage.listAttachments(doc.id);
  const next: ImportedBodyRecord[] = [];
  for (const name of names) {
    const bytes = await runtime.storage.readAttachment(doc.id, name);
    if (!bytes) {
      continue;
    }
    const bodyId = name.split('.')[0] as NodeId;
    const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
    if (ext !== 'stl' && ext !== '3mf' && ext !== 'step') {
      continue;
    }
    const node = doc.nodes[bodyId];
    if (node?.kind !== 'body') {
      continue;
    }
    const mesh =
      ext === '3mf'
        ? parseThreeMf(bytes)
        : ext === 'stl'
          ? parseStl(bytes)
          : meshFromTessellation(new Float32Array(), new Uint32Array());
    if (ext === 'step') {
      continue;
    }
    next.push({ bodyId, format: ext, fileName: name, mesh, sourceBytes: bytes });
  }
  setImportedBodies(next);
}

export async function importBytes(
  runtime: AppRuntime,
  fileName: string,
  bytes: Uint8Array,
  showToast: ShowToast,
): Promise<void> {
  const kind = detectImportKind(fileName, bytes);
  if (kind === '3da') {
    await runtime.launch.flushAutosave('manual');
    const opened = unpackProjectArchive(bytes);
    runtime.store.replaceDocument(opened.document, 'Open project');
    const imported: ImportedBodyRecord[] = [];
    for (const [path, data] of Object.entries(opened.attachments)) {
      const base = path.replaceAll('\\', '/').split('/').pop() ?? path;
      const bodyId = base.split('.')[0] as NodeId;
      const ext = base.includes('.') ? base.slice(base.lastIndexOf('.') + 1) : '';
      if ((ext === 'stl' || ext === '3mf') && opened.document.nodes[bodyId]?.kind === 'body') {
        const mesh = ext === '3mf' ? parseThreeMf(data) : parseStl(data);
        imported.push({ bodyId, format: ext, fileName: base, mesh, sourceBytes: data });
        await runtime.storage.writeAttachment(opened.document.id, `${bodyId}.${ext}`, data);
      }
    }
    setImportedBodies(imported);
    await runtime.storage.saveProject(opened.document);
    showToast(`Opened ${opened.document.name}`);
    return;
  }
  if (kind === 'stl') {
    addImportedBody(runtime, 'stl', fileName, parseStl(bytes), bytes);
    showToast(`Imported ${fileName}`);
    return;
  }
  if (kind === '3mf') {
    addImportedBody(runtime, '3mf', fileName, parseThreeMf(bytes), bytes);
    showToast(`Imported ${fileName}`);
    return;
  }
  await importStepFile(runtime, fileName, bytes, showToast);
}

async function importStepFile(
  runtime: AppRuntime,
  fileName: string,
  bytes: Uint8Array,
  showToast: ShowToast,
): Promise<void> {
  const handle = runtime.model.kernelHandle;
  await handle.init();
  if (handle.getStatus() !== 'ready') {
    showToast(handle.getErrorMessage() ?? 'Model kernel is not ready.', 'warn');
    return;
  }
  const result = await handle.kernel.importStep({ bytes }, { lane: 'job' });
  if (result.shapes.length === 0) {
    showToast('The STEP file did not contain a solid.', 'warn');
    return;
  }
  for (const shape of result.shapes) {
    const tess = await handle.kernel.tessellate({ handleId: shape.handleId, quality: 'standard' });
    addImportedBody(
      runtime,
      'step',
      fileName,
      meshFromTessellation(tess.mesh.positionsMm, tess.mesh.indices),
      bytes,
      shape.handleId,
    );
  }
  showToast(`Imported ${fileName}`);
}

export function buildProjectArchive(runtime: AppRuntime): File {
  const doc = runtime.store.getDocument();
  const attachments: Record<string, Uint8Array> = {};
  for (const record of getImportedBodies()) {
    attachments[`imports/${record.bodyId}.${record.format}`] = record.sourceBytes;
  }
  const bytes = packProjectArchive({
    document: doc,
    appVersion: APP_VERSION,
    attachments,
  });
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new File([copy], fileNameWithExtension(doc.name, '.3da'), { type: 'application/zip' });
}

export function buildMeshExport(runtime: AppRuntime, format: 'stl' | '3mf'): File | null {
  const meshes: ImportedMesh[] = [];
  for (const view of runtime.model.rebuild.getMeshes()) {
    meshes.push(meshFromTessellation(view.mesh.positionsMm, view.mesh.indices));
  }
  for (const record of getImportedBodies()) {
    meshes.push(record.mesh);
  }
  if (meshes.length === 0) {
    return null;
  }
  const name = fileNameWithExtension(
    runtime.store.getDocument().name,
    format === 'stl' ? '.stl' : '.3mf',
  );
  const bytes = format === 'stl' ? writeBinaryStl(meshes, '3danywhere') : writeThreeMf(meshes);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new File([copy], name, { type: 'application/octet-stream' });
}

export async function buildStepExport(runtime: AppRuntime): Promise<File | null> {
  const handle = runtime.model.kernelHandle;
  await handle.init();
  const handleIds = [
    ...runtime.model.rebuild.getMeshes().map((view) => view.handleId),
    ...getImportedBodies()
      .map((record) => record.kernelHandleId)
      .filter((id): id is string => id !== undefined),
  ];
  if (handleIds.length === 0 || handle.getStatus() !== 'ready') {
    return null;
  }
  const result = await handle.kernel.exportStep({ handleIds }, { lane: 'job' });
  const copy = new Uint8Array(result.bytes.byteLength);
  copy.set(result.bytes);
  return new File([copy], fileNameWithExtension(runtime.store.getDocument().name, '.step'), {
    type: 'application/octet-stream',
  });
}
