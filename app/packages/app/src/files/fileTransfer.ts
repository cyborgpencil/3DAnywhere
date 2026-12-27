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
import {
  applySolidMovesToImportedMesh,
  applySolidMovesToPositions,
  collectActiveSolidMovesForBody,
} from '../model/importedBodyTransforms';
import { clearMeshRegistry, getMeshStore, reloadProjectMeshes } from '../meshMode/meshRegistry';
import { meshHandleId } from '../meshMode/meshHandleIds';
import type { AppRuntime } from '../runtime';
import { import3dModelBytes } from './import3d/import3dService';
import { reloadMeshAttachments } from './reloadImportedAttachments';

export { reloadMeshAttachments };
import { getIncludeScansInSharePref } from './exportPrefs';
import { openGoogleDriveTab } from './googleDriveUrl';
import type { ShowToast } from './projectFileActions';
import {
  buildStepExport,
  clearStepExportCacheForTests,
  collectVisibleMeshOnlyBodyNames,
  formatStepPartialMeshWarning,
  getCachedStepExport,
  prewarmStepExport,
  showStepMissingToast,
} from './stepExport';

const APP_VERSION = DEFAULT_APP_VERSION;

export { GOOGLE_DRIVE_UPLOAD_URL, openGoogleDriveTab } from './googleDriveUrl';
export { buildStepExport, clearStepExportCacheForTests, getCachedStepExport, prewarmStepExport };

export { import3dModelBytes };

import { getImportedBodies, setImportedBodies, type ImportedBodyRecord } from './importRegistry';

function collectExportMeshItems(runtime: AppRuntime, doc: ProjectDocument): LayFlatInput[] {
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
    const node = doc.nodes[record.bodyId];
    if (node?.kind === 'body' && !node.visible) continue;
    const moves = collectActiveSolidMovesForBody(
      doc,
      record.bodyId,
      record.kernelHandleId ?? record.bodyId,
    );
    items.push({
      mesh: applySolidMovesToImportedMesh(record.mesh, moves),
      name: node?.name ?? record.fileName,
      colorHex: styles?.[record.bodyId]?.colorHex,
    });
  }
  const meshStore = getMeshStore();
  for (const body of getMeshBodies(doc)) {
    if (!body.visible || !body.meshRef) continue;
    const poly = meshStore.get(body.meshRef);
    if (!poly) continue;
    const tri = triangulate(poly);
    const moves = collectActiveSolidMovesForBody(doc, body.id, meshHandleId(body.id));
    const movedPositions = applySolidMovesToPositions(poly.positionsMm, moves);
    items.push({
      mesh: meshFromTessellation(movedPositions, tri.indices),
      name: body.name,
      colorHex: styles?.[body.id]?.colorHex,
    });
  }
  return items;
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

import { stripReferenceScansFromDocument } from './stripReferenceScans';

export { stripReferenceScansFromDocument };

/** Packs the active project and imported attachments into a `.3da` File. */
export function buildProjectArchive(
  runtime: AppRuntime,
  options?: { readonly includeReferenceScans?: boolean | undefined },
): File {
  const rawDoc = runtime.store.getDocument();
  const includeScans = options?.includeReferenceScans ?? true;
  const doc = includeScans ? rawDoc : stripReferenceScansFromDocument(rawDoc);
  const attachments: Record<string, Uint8Array> = {
    ...getLiveImageAttachments(rawDoc),
    ...(includeScans ? getLiveScanAttachments(rawDoc) : {}),
    ...exportMeshAttachments(rawDoc, getMeshStore()),
  };
  for (const record of getImportedBodies()) {
    attachments[`imports/${record.bodyId}.${record.format}`] = record.sourceBytes;
  }
  const bytes = packProjectArchive({
    document: doc,
    appVersion: APP_VERSION,
    workspace: runtime.workspace.capture(rawDoc.id),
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
  suppressUnavailableToast = false,
): ShareExportResult {
  if (result === 'unavailable' && suppressUnavailableToast) return result;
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
  options?: {
    readonly suppressUnavailableToast?: boolean | undefined;
    readonly includeReferenceScans?: boolean | undefined;
  },
): Promise<ShareExportResult | 'exported'> {
  const includeReferenceScans =
    options?.includeReferenceScans ?? (shared ? getIncludeScansInSharePref() : true);
  const file = buildProjectArchive(runtime, { includeReferenceScans });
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
  return emitShareResultToast(
    showToast,
    file.name,
    result,
    false,
    options?.suppressUnavailableToast,
  );
}

function finishDriveSave(file: File, showToast: ShowToast, laidFlat = false): true {
  downloadFile(file);
  openGoogleDriveTab();
  showToast(`Saved ${file.name}${laidFlat ? ' (laid flat)' : ''} — upload it in Google Drive`);
  return true;
}

/** Saves the `.3da` archive locally and opens Google Drive in a new tab for desktop upload. */
export async function saveProjectToGoogleDrive(
  r: AppRuntime,
  t: ShowToast,
  options?: { readonly includeReferenceScans?: boolean | undefined },
): Promise<boolean> {
  const includeReferenceScans = options?.includeReferenceScans ?? getIncludeScansInSharePref();
  const file = buildProjectArchive(r, { includeReferenceScans });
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
    readonly includeReferenceScans?: boolean | undefined;
  },
): Promise<ShareExportResult> {
  const doc = runtime.store.getDocument();
  const nav = navigator as Navigator & {
    readonly canShare?: ((data: ShareData) => boolean) | undefined;
    readonly share?: ((data: ShareData) => Promise<void>) | undefined;
  };
  if (isFileShareSupported(nav) && typeof nav.share === 'function') {
    const result = await exportProjectArchive(runtime, showToast, true, {
      includeReferenceScans: options?.includeReferenceScans,
    });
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
  showToast('Could not open the device share sheet — use Google Drive or Download', 'warn');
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
  const items = collectExportMeshItems(runtime, doc);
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
    readonly suppressUnavailableToast?: boolean | undefined;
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
    return emitShareResultToast(
      showToast,
      file.name,
      await shareExportFile(file),
      layFlat,
      options.suppressUnavailableToast,
    );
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

/** Exports or shares all kernel solids in the active project as a STEP file. */
export async function exportStepFile(
  runtime: AppRuntime,
  showToast: ShowToast,
  options?: { readonly share?: boolean; readonly suppressUnavailableToast?: boolean },
): Promise<ShareExportResult | 'exported' | 'empty'> {
  const cached = options?.share ? getCachedStepExport(runtime) : null;
  const file = cached ?? (await buildStepExport(runtime));
  if (!file) {
    showStepMissingToast(runtime, showToast);
    return 'empty';
  }
  const meshOnlyNames = collectVisibleMeshOnlyBodyNames(runtime.store.getDocument());
  if (options?.share) {
    const res = await shareExportFile(file);
    const outcome = emitShareResultToast(
      showToast,
      file.name,
      res,
      false,
      options.suppressUnavailableToast,
    );
    if (meshOnlyNames.length > 0 && res !== 'aborted') {
      showToast(formatStepPartialMeshWarning(file.name, meshOnlyNames), 'warn');
    }
    return outcome;
  }
  downloadFile(file);
  if (meshOnlyNames.length > 0) {
    showToast(formatStepPartialMeshWarning(file.name, meshOnlyNames), 'warn');
  } else {
    showToast(`Exported ${file.name}`);
  }
  return 'exported';
}

/** Saves the STEP export locally and opens Google Drive in a new tab for desktop upload. */
export async function saveStepToGoogleDrive(
  runtime: AppRuntime,
  showToast: ShowToast,
): Promise<boolean> {
  const file = getCachedStepExport(runtime) ?? (await buildStepExport(runtime));
  if (!file) {
    showStepMissingToast(runtime, showToast);
    return false;
  }
  const meshOnlyNames = collectVisibleMeshOnlyBodyNames(runtime.store.getDocument());
  const ok = finishDriveSave(file, showToast);
  if (meshOnlyNames.length > 0) {
    showToast(formatStepPartialMeshWarning(file.name, meshOnlyNames), 'warn');
  }
  return ok;
}
