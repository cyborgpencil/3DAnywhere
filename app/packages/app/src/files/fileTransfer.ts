import {
  CURRENT_SCHEMA_VERSION,
  addNodeCommand,
  createDefaultWorkspace,
  getMeshBodies,
  type BodyNode,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import { triangulate } from '@3da/mesh';
import {
  DEFAULT_APP_VERSION,
  detectImportKind,
  downloadFile,
  fileNameWithExtension,
  formatShareExportToast,
  layFlatForPrint,
  meshFromTessellation,
  packProjectArchive,
  parseStl,
  parseThreeMf,
  shareExportFile,
  unpackProjectArchive,
  writeBinaryStl,
  writeThreeMf,
  type ImportedMesh,
  type LayFlatInput,
} from '@3da/io';
import { clearImageRegistry, getLiveImageAttachments } from '../images/imageRegistry';
import { importImageBytes, reloadProjectImages } from '../images/imageTransfer';
import {
  clearScanRegistry,
  getLiveScanAttachments,
  reloadProjectScans,
} from '../scanMode/scanRegistry';
import {
  clearMeshRegistry,
  getLiveMeshAttachments,
  getMeshStore,
  reloadProjectMeshes,
} from '../meshMode/meshRegistry';
import type { AppRuntime } from '../runtime';
import {
  getImportedBodies,
  setImportedBodies,
  upsertImportedBody,
  type ImportFormat,
  type ImportedBodyRecord,
} from './importRegistry';
import type { ShowToast } from './projectFileActions';

const APP_VERSION = DEFAULT_APP_VERSION;

function nextImportName(doc: ProjectDocument): string {
  const count = Object.values(doc.nodes).filter(
    (node) => node.kind === 'body' && node.sourceFeatureId === null,
  ).length;
  return `Import ${String(count + 1)}`;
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

/** Parses stored STL/3MF attachments into imported body records for an opened document. */
export async function reloadMeshAttachments(
  runtime: AppRuntime,
  doc: ProjectDocument,
  meshNames: readonly string[],
): Promise<void> {
  const next: ImportedBodyRecord[] = [];
  for (const name of meshNames) {
    const bytes = await runtime.storage.readAttachment(doc.id, name);
    if (!bytes) {
      continue;
    }
    const bodyId = name.split('.')[0] as NodeId;
    const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
    if ((ext !== 'stl' && ext !== '3mf') || doc.nodes[bodyId]?.kind !== 'body') {
      continue;
    }
    const mesh = ext === '3mf' ? parseThreeMf(bytes) : parseStl(bytes);
    next.push({ bodyId, format: ext, fileName: name, mesh, sourceBytes: bytes });
  }
  setImportedBodies(next);
}

async function importProjectArchive(
  runtime: AppRuntime,
  bytes: Uint8Array,
  showToast: ShowToast,
): Promise<void> {
  await runtime.launch.flushAutosave('manual');
  await runtime.workspace.flush();
  const opened = unpackProjectArchive(bytes);
  runtime.workspace.requestRestore(
    opened.document.id,
    opened.workspace ??
      createDefaultWorkspace(opened.document.activeSketchId !== null ? 'sketch' : 'part'),
  );
  runtime.workspace.setSchemaMigrationNotice(
    opened.document.id,
    opened.schemaVersion < CURRENT_SCHEMA_VERSION ? opened.schemaVersion : null,
  );
  runtime.store.replaceDocument(opened.document, 'Open project');
  clearImageRegistry();
  clearScanRegistry();
  clearMeshRegistry();
  const imported: ImportedBodyRecord[] = [];
  for (const [path, data] of Object.entries(opened.attachments)) {
    const normalized = path.replaceAll('\\', '/');
    if (
      normalized.startsWith('images/') ||
      normalized.startsWith('scans/') ||
      normalized.startsWith('meshes/')
    ) {
      await runtime.storage.writeAttachment(opened.document.id, normalized, data);
      continue;
    }
    const base = normalized.split('/').pop() ?? path;
    const bodyId = base.split('.')[0] as NodeId;
    const ext = base.includes('.') ? base.slice(base.lastIndexOf('.') + 1) : '';
    if ((ext === 'stl' || ext === '3mf') && opened.document.nodes[bodyId]?.kind === 'body') {
      const mesh = ext === '3mf' ? parseThreeMf(data) : parseStl(data);
      imported.push({ bodyId, format: ext, fileName: base, mesh, sourceBytes: data });
      await runtime.storage.writeAttachment(opened.document.id, `${bodyId}.${ext}`, data);
    }
  }
  setImportedBodies(imported);
  await reloadProjectImages(runtime.storage, opened.document);
  await reloadProjectScans(runtime.storage, opened.document);
  await reloadProjectMeshes(runtime.storage, opened.document);
  await runtime.storage.saveProject(opened.document);
  if (opened.workspace) await runtime.storage.writeWorkspace(opened.document.id, opened.workspace);
  showToast(`Opened ${opened.document.name}`);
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

/** Imports `.3da`, STL, 3MF, or STEP bytes into the active project. */
export async function importBytes(
  runtime: AppRuntime,
  fileName: string,
  bytes: Uint8Array,
  showToast: ShowToast,
): Promise<void> {
  const kind = detectImportKind(fileName, bytes);
  if (kind === '3da') {
    await importProjectArchive(runtime, bytes, showToast);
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
  if (kind === 'image') {
    await importImageBytes(runtime, fileName, bytes, showToast);
    return;
  }
  await importStepFile(runtime, fileName, bytes, showToast);
}

/** Packs the active project and imported attachments into a `.3da` File. */
export function buildProjectArchive(runtime: AppRuntime): File {
  const doc = runtime.store.getDocument();
  const attachments: Record<string, Uint8Array> = {
    ...getLiveImageAttachments(doc),
    ...getLiveScanAttachments(doc),
    ...getLiveMeshAttachments(doc),
  };
  for (const record of getImportedBodies()) {
    attachments[`imports/${record.bodyId}.${record.format}`] = record.sourceBytes;
  }
  const bytes = packProjectArchive({
    document: doc,
    appVersion: APP_VERSION,
    workspace: runtime.workspace.capture(doc.id),
    attachments,
  });
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new File([copy], fileNameWithExtension(doc.name, '.3da'), { type: 'application/zip' });
}

/** Exports or shares the active project as a `.3da` archive and marks it exported. */
export async function exportProjectArchive(
  runtime: AppRuntime,
  showToast: ShowToast,
  shared: boolean,
): Promise<void> {
  const file = buildProjectArchive(runtime);
  const docId = runtime.store.getDocument().id;
  if (!shared) {
    downloadFile(file);
    await runtime.storage.markExported(docId);
    runtime.workspace.dismissSchemaMigrationNotice(docId);
    showToast(`Exported ${file.name}`);
    return;
  }
  const result = await shareExportFile(file);
  if (result !== 'aborted') {
    await runtime.storage.markExported(docId);
    runtime.workspace.dismissSchemaMigrationNotice(docId);
  }
  const toast = formatShareExportToast(file.name, result);
  if (toast) showToast(toast);
}

/** Builds a binary STL or 3MF File from all visible solids and imported meshes. */
export function buildMeshExport(
  runtime: AppRuntime,
  format: 'stl' | '3mf',
  options?: {
    readonly layFlat?: boolean | undefined;
    readonly preserveAssembly?: boolean | undefined;
  },
): File | null {
  const doc = runtime.store.getDocument();
  const styles = doc.bodyStyles;
  const items: LayFlatInput[] = [];
  for (const view of runtime.model.rebuild.getMeshes()) {
    const key = view.featureId ?? view.handleId;
    const featName = view.featureId ? doc.nodes[view.featureId]?.name : undefined;
    items.push({
      mesh: meshFromTessellation(view.mesh.positionsMm, view.mesh.indices),
      name: featName ?? view.handleId,
      colorHex: styles?.[key]?.colorHex ?? styles?.[view.handleId]?.colorHex,
    });
  }
  for (const record of getImportedBodies()) {
    items.push({
      mesh: record.mesh,
      name: doc.nodes[record.bodyId]?.name ?? record.fileName,
      colorHex: styles?.[record.bodyId]?.colorHex,
    });
  }
  const meshStore = getMeshStore();
  for (const body of getMeshBodies(doc)) {
    if (!body.visible || !body.meshRef) continue;
    const poly = meshStore.get(body.meshRef);
    if (!poly) continue;
    const tri = triangulate(poly);
    items.push({
      mesh: meshFromTessellation(poly.positionsMm, tri.indices),
      name: body.name,
      colorHex: styles?.[body.id]?.colorHex,
    });
  }
  if (items.length === 0) {
    return null;
  }
  const layFlat = options?.layFlat ?? true;
  const arranged = layFlat
    ? layFlatForPrint(items, { preserveAssembly: options?.preserveAssembly })
    : {
        meshes: items.map((item) => item.mesh),
        colorsHex: items.map((item) => item.colorHex),
      };
  const name = fileNameWithExtension(doc.name, format === 'stl' ? '.stl' : '.3mf');
  const bytes =
    format === 'stl'
      ? writeBinaryStl(arranged.meshes, '3danywhere')
      : writeThreeMf(arranged.meshes, 'Part', arranged.colorsHex);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const mimeType = format === 'stl' ? 'model/stl' : 'model/3mf';
  return new File([copy], name, { type: mimeType });
}

/** Exports or shares all visible solids and imported meshes as STL or 3MF (preserving Lay flat). */
export async function exportMeshFile(
  runtime: AppRuntime,
  showToast: ShowToast,
  format: 'stl' | '3mf',
  options?: {
    readonly layFlat?: boolean | undefined;
    readonly preserveAssembly?: boolean | undefined;
    readonly share?: boolean | undefined;
  },
): Promise<void> {
  const layFlat = options?.layFlat ?? true;
  const preserveAssembly = options?.preserveAssembly ?? false;
  const file = buildMeshExport(runtime, format, { layFlat, preserveAssembly });
  if (!file) {
    showToast('Nothing to export. Import or extrude a solid first.', 'warn');
    return;
  }
  if (options?.share) {
    const result = await shareExportFile(file);
    const toast = formatShareExportToast(file.name, result, layFlat);
    if (toast) showToast(toast);
    return;
  }
  downloadFile(file);
  showToast(layFlat ? `Exported ${file.name} (laid flat)` : `Exported ${file.name}`);
}

/** Builds a STEP File from all kernel solids in the active project. */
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
    type: 'model/step',
  });
}

/** Exports or shares all kernel solids in the active project as a STEP file. */
export async function exportStepFile(
  runtime: AppRuntime,
  showToast: ShowToast,
  options?: { readonly share?: boolean | undefined },
): Promise<void> {
  const file = await buildStepExport(runtime);
  if (!file) {
    const hasMesh = getMeshBodies(runtime.store.getDocument()).length > 0;
    showToast(
      hasMesh
        ? 'STEP export only supports solid bodies (mesh bodies export as STL or 3MF).'
        : 'STEP export needs a solid body (Extrude or imported STEP).',
      'warn',
    );
    return;
  }
  if (options?.share) {
    const result = await shareExportFile(file);
    const toast = formatShareExportToast(file.name, result);
    if (toast) showToast(toast);
    return;
  }
  downloadFile(file);
  showToast(`Exported ${file.name}`);
}
