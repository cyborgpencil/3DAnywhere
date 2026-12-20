import {
  CURRENT_SCHEMA_VERSION,
  createDefaultWorkspace,
  getMeshBodies,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import { exportMeshAttachments, triangulate } from '@3da/mesh';
import {
  DEFAULT_APP_VERSION,
  detectImportKind,
  downloadFile,
  fileNameWithExtension,
  formatShareExportToast,
  isAbortError,
  isFileShareSupported,
  layFlatForPrint,
  meshFromTessellation,
  packProjectArchive,
  parseStl,
  parseThreeMf,
  shareExportFile,
  unpackProjectArchive,
  writeBinaryStl,
  writeGlbMesh,
  writeObjMesh,
  writeThreeMf,
  type LayFlatInput,
  type ShareExportResult,
} from '@3da/io';
import { clearImageRegistry, getLiveImageAttachments } from '../images/imageRegistry';
import { importImageBytes, reloadProjectImages } from '../images/imageTransfer';
import {
  clearScanRegistry,
  getLiveScanAttachments,
  reloadProjectScans,
} from '../scanMode/scanRegistry';
import { clearMeshRegistry, getMeshStore, reloadProjectMeshes } from '../meshMode/meshRegistry';
import type { AppRuntime } from '../runtime';
import { import3dModelBytes } from './import3d/import3dService';
import { getImportedBodies, setImportedBodies, type ImportedBodyRecord } from './importRegistry';
import type { ShowToast } from './projectFileActions';

const APP_VERSION = DEFAULT_APP_VERSION;

export const GOOGLE_DRIVE_UPLOAD_URL = 'https://drive.google.com/drive/my-drive';

/** Opens Google Drive in a new tab so desktop users can upload the saved file. */
export function openGoogleDriveTab(): Window | null {
  if (typeof window === 'undefined' || typeof window.open !== 'function') return null;
  return window.open(GOOGLE_DRIVE_UPLOAD_URL, '_blank', 'noopener,noreferrer');
}

export { import3dModelBytes };

/** Parses stored STL/3MF attachments into imported body records for an opened document. */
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
    if ((ext !== 'stl' && ext !== '3mf') || doc.nodes[bodyId]?.kind !== 'body') continue;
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
    } else if (
      (ext === 'step' || ext === 'iges') &&
      opened.document.nodes[bodyId]?.kind === 'body'
    ) {
      await runtime.storage.writeAttachment(opened.document.id, `${bodyId}.${ext}`, data);
      const handle = runtime.model.kernelHandle;
      await handle.init();
      if (handle.getStatus() === 'ready') {
        const res =
          ext === 'step'
            ? await handle.kernel.importStep({ bytes: data, fileName: base }, { lane: 'job' })
            : await handle.kernel.importIges({ bytes: data, fileName: base }, { lane: 'job' });
        const first = res.shapes[0];
        if (first) {
          const tess = await handle.kernel.tessellate({
            handleId: first.handleId,
            quality: 'standard',
          });
          imported.push({
            bodyId,
            format: ext,
            fileName: base,
            mesh: meshFromTessellation(tess.mesh.positionsMm, tess.mesh.indices),
            sourceBytes: data,
            kernelHandleId: first.handleId,
            kernelMesh: tess.mesh,
          });
        }
      }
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

/** Imports `.3da`, 3D CAD/mesh files, or reference image bytes into the active project. */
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
  if (kind === 'image') {
    await importImageBytes(runtime, fileName, bytes, showToast);
    return;
  }
  await import3dModelBytes(runtime, fileName, bytes, showToast, { frameCamera: false });
}

/** Packs the active project and imported attachments into a `.3da` File. */
export function buildProjectArchive(runtime: AppRuntime): File {
  const doc = runtime.store.getDocument();
  const attachments: Record<string, Uint8Array> = {
    ...getLiveImageAttachments(doc),
    ...getLiveScanAttachments(doc),
    ...exportMeshAttachments(doc, getMeshStore()),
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

function emitShareResultToast(
  showToast: ShowToast,
  fileName: string,
  result: ShareExportResult,
  laidFlat = false,
): ShareExportResult {
  const toast = formatShareExportToast(fileName, result, laidFlat);
  if (toast) {
    if (result === 'unavailable') showToast(toast, 'warn');
    else showToast(toast);
  }
  return result;
}

/** Exports or shares the active project as a `.3da` archive and marks it exported. */
export async function exportProjectArchive(
  runtime: AppRuntime,
  showToast: ShowToast,
  shared: boolean,
): Promise<ShareExportResult | 'exported'> {
  const file = buildProjectArchive(runtime);
  const docId = runtime.store.getDocument().id;
  if (!shared) {
    downloadFile(file);
    await runtime.storage.markExported(docId);
    runtime.workspace.dismissSchemaMigrationNotice(docId);
    showToast(`Exported ${file.name}`);
    return 'exported';
  }
  const result = await shareExportFile(file);
  if (result === 'shared' || result === 'shared-txt') {
    await runtime.storage.markExported(docId);
    runtime.workspace.dismissSchemaMigrationNotice(docId);
  }
  return emitShareResultToast(showToast, file.name, result);
}

function finishDriveSave(file: File, showToast: ShowToast, laidFlat = false): true {
  downloadFile(file);
  openGoogleDriveTab();
  showToast(`Saved ${file.name}${laidFlat ? ' (laid flat)' : ''} — upload it in Google Drive`);
  return true;
}

/** Saves the `.3da` archive locally and opens Google Drive in a new tab for desktop upload. */
export async function saveProjectToGoogleDrive(r: AppRuntime, t: ShowToast): Promise<boolean> {
  const file = buildProjectArchive(r);
  const docId = r.store.getDocument().id;
  finishDriveSave(file, t);
  await r.storage.markExported(docId);
  r.workspace.dismissSchemaMigrationNotice(docId);
  return true;
}

function getFallbackShareUrl(): string {
  try {
    const p = new URL(window.location.href);
    if (p.protocol === 'http:' || p.protocol === 'https:') {
      return `${p.origin}${p.pathname === '/' ? '' : p.pathname}`;
    }
  } catch {
    // Fallback to production URL.
  }
  return 'https://3danywhere.vercel.app';
}

/** Shares the `.3da` archive via Web Share when file-share is supported, else shares URL (never downloads). */
export async function shareProjectOrLink(
  runtime: AppRuntime,
  showToast: ShowToast,
  options?: {
    readonly title?: string | undefined;
    readonly text?: string | undefined;
    readonly url?: string | undefined;
  },
): Promise<ShareExportResult> {
  const doc = runtime.store.getDocument();
  const nav = navigator as Navigator & {
    readonly canShare?: ((data: ShareData) => boolean) | undefined;
    readonly share?: ((data: ShareData) => Promise<void>) | undefined;
  };
  if (isFileShareSupported(nav) && typeof nav.share === 'function') {
    const result = await exportProjectArchive(runtime, showToast, true);
    return result === 'exported' ? 'unavailable' : result;
  }
  if (typeof nav.share === 'function') {
    const shareUrl = options?.url ?? getFallbackShareUrl();
    try {
      await nav.share({
        title: options?.title ?? `3DAnywhere — ${doc.name}`,
        text: options?.text ?? `Check out "${doc.name}" in 3DAnywhere`,
        url: shareUrl,
      });
      showToast(`Shared ${doc.name}`);
      return 'shared';
    } catch (error) {
      if (isAbortError(error)) {
        return 'aborted';
      }
    }
  }
  showToast('Native file share unavailable — choose Google Drive or Download', 'warn');
  return 'unavailable';
}

/** Builds a binary STL, 3MF, OBJ, or GLB File from all visible solids and imported meshes. */
export function buildMeshExport(
  runtime: AppRuntime,
  format: 'stl' | '3mf' | 'obj' | 'glb',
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
  if (items.length === 0) return null;
  const supportsLayFlat = format === 'stl' || format === '3mf';
  const layFlat = supportsLayFlat && (options?.layFlat ?? true);
  const arranged = layFlat
    ? layFlatForPrint(items, { preserveAssembly: options?.preserveAssembly })
    : {
        meshes: items.map((item) => item.mesh),
        colorsHex: items.map((item) => item.colorHex),
      };
  const ext =
    format === 'stl' ? '.stl' : format === '3mf' ? '.3mf' : format === 'obj' ? '.obj' : '.glb';
  const name = fileNameWithExtension(doc.name, ext);
  const bytes =
    format === 'stl'
      ? writeBinaryStl(arranged.meshes, '3danywhere')
      : format === '3mf'
        ? writeThreeMf(arranged.meshes, 'Part', arranged.colorsHex)
        : format === 'obj'
          ? writeObjMesh(
              arranged.meshes,
              items.map((item) => item.name ?? 'Part'),
            )
          : writeGlbMesh(arranged.meshes, arranged.colorsHex);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const mimeType =
    format === 'stl'
      ? 'model/stl'
      : format === '3mf'
        ? 'model/3mf'
        : format === 'obj'
          ? 'model/obj'
          : 'model/gltf-binary';
  return new File([copy], name, { type: mimeType });
}

/** Exports or shares all visible solids and imported meshes as STL, 3MF, OBJ, or GLB. */
export async function exportMeshFile(
  runtime: AppRuntime,
  showToast: ShowToast,
  format: 'stl' | '3mf' | 'obj' | 'glb',
  options?: {
    readonly layFlat?: boolean | undefined;
    readonly preserveAssembly?: boolean | undefined;
    readonly share?: boolean | undefined;
  },
): Promise<ShareExportResult | 'exported' | 'empty'> {
  const supportsLayFlat = format === 'stl' || format === '3mf';
  const layFlat = supportsLayFlat && (options?.layFlat ?? true);
  const preserveAssembly = options?.preserveAssembly ?? false;
  const file = buildMeshExport(runtime, format, { layFlat, preserveAssembly });
  if (!file) {
    showToast('Nothing to export. Import or extrude a solid first.', 'warn');
    return 'empty';
  }
  if (options?.share) {
    return emitShareResultToast(showToast, file.name, await shareExportFile(file), layFlat);
  }
  downloadFile(file);
  showToast(layFlat ? `Exported ${file.name} (laid flat)` : `Exported ${file.name}`);
  return 'exported';
}

/** Saves an STL, 3MF, OBJ, or GLB file locally and opens Google Drive for desktop upload. */
export function saveMeshToGoogleDrive(
  runtime: AppRuntime,
  showToast: ShowToast,
  format: 'stl' | '3mf' | 'obj' | 'glb',
  options?: {
    readonly layFlat?: boolean | undefined;
    readonly preserveAssembly?: boolean | undefined;
  },
): boolean {
  const layFlat = (format === 'stl' || format === '3mf') && (options?.layFlat ?? true);
  const file = buildMeshExport(runtime, format, {
    layFlat,
    preserveAssembly: options?.preserveAssembly ?? false,
  });
  if (!file) {
    showToast('Nothing to export. Import or extrude a solid first.', 'warn');
    return false;
  }
  return finishDriveSave(file, showToast, layFlat);
}

let cachedStepExport: { readonly key: string; readonly file: File } | null = null;
let stepPrewarmInFlight: string | null = null;

function collectStepHandleIds(runtime: AppRuntime): string[] {
  return [
    ...runtime.model.rebuild.getMeshes().map((view) => view.handleId),
    ...getImportedBodies()
      .map((record) => record.kernelHandleId)
      .filter((id): id is string => id !== undefined),
  ];
}

function stepExportCacheKey(runtime: AppRuntime, handleIds: readonly string[]): string {
  const doc = runtime.store.getDocument();
  const versions = runtime.model.rebuild
    .getMeshes()
    .map((view) => view.mesh.meshVersion ?? view.handleId);
  return `${doc.id}|${doc.name}|${handleIds.join(',')}|${versions.join(',')}`;
}

/** Clears the cached STEP export used to preserve tap gestures on Share. */
export function clearStepExportCacheForTests(): void {
  cachedStepExport = null;
  stepPrewarmInFlight = null;
}

/** Builds a STEP File from all kernel solids in the active project and refreshes the share cache. */
export async function buildStepExport(runtime: AppRuntime): Promise<File | null> {
  const handle = runtime.model.kernelHandle;
  await handle.init();
  const handleIds = collectStepHandleIds(runtime);
  if (handleIds.length === 0 || handle.getStatus() !== 'ready') return null;
  const key = stepExportCacheKey(runtime, handleIds);
  const result = await handle.kernel.exportStep({ handleIds }, { lane: 'job' });
  const copy = new Uint8Array(result.bytes.byteLength);
  copy.set(result.bytes);
  const file = new File([copy], fileNameWithExtension(runtime.store.getDocument().name, '.step'), {
    type: 'model/step',
  });
  cachedStepExport = { key, file };
  return file;
}

/** Pre-builds the active project's STEP file in the background so Share stays inside the tap gesture. */
export function prewarmStepExport(runtime: AppRuntime): void {
  const handle = runtime.model.kernelHandle;
  if (handle.getStatus() !== 'ready') return;
  const handleIds = collectStepHandleIds(runtime);
  if (handleIds.length === 0) return;
  const key = stepExportCacheKey(runtime, handleIds);
  if (cachedStepExport?.key === key || stepPrewarmInFlight === key) return;
  stepPrewarmInFlight = key;
  void buildStepExport(runtime)
    .catch(() => undefined)
    .finally(() => {
      if (stepPrewarmInFlight === key) stepPrewarmInFlight = null;
    });
}

function showStepMissingToast(runtime: AppRuntime, showToast: ShowToast): void {
  const hasMesh = getMeshBodies(runtime.store.getDocument()).length > 0;
  showToast(
    hasMesh
      ? 'STEP export only supports solid bodies (mesh bodies export as STL or 3MF).'
      : 'STEP export needs a solid body (Extrude, imported STEP, or IGES).',
    'warn',
  );
}

/** Exports or shares all kernel solids in the active project as a STEP file. */
export async function exportStepFile(
  runtime: AppRuntime,
  showToast: ShowToast,
  options?: { readonly share?: boolean | undefined },
): Promise<ShareExportResult | 'exported' | 'empty'> {
  if (options?.share) {
    const handleIds = collectStepHandleIds(runtime);
    const key = stepExportCacheKey(runtime, handleIds);
    if (handleIds.length > 0 && cachedStepExport?.key === key) {
      const f = cachedStepExport.file;
      return emitShareResultToast(showToast, f.name, await shareExportFile(f));
    }
  }
  const file = await buildStepExport(runtime);
  if (!file) {
    showStepMissingToast(runtime, showToast);
    return 'empty';
  }
  if (options?.share) {
    return emitShareResultToast(showToast, file.name, await shareExportFile(file));
  }
  downloadFile(file);
  showToast(`Exported ${file.name}`);
  return 'exported';
}

/** Saves the STEP export locally and opens Google Drive in a new tab for desktop upload. */
export async function saveStepToGoogleDrive(
  runtime: AppRuntime,
  showToast: ShowToast,
): Promise<boolean> {
  const handleIds = collectStepHandleIds(runtime);
  const key = stepExportCacheKey(runtime, handleIds);
  if (handleIds.length > 0 && cachedStepExport?.key === key) {
    return finishDriveSave(cachedStepExport.file, showToast);
  }
  const file = await buildStepExport(runtime);
  if (!file) {
    showStepMissingToast(runtime, showToast);
    return false;
  }
  return finishDriveSave(file, showToast);
}
