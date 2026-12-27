import { getMeshBodies, type ProjectDocument } from '@3da/core';
import type { ExportStepTransform } from '@3da/kernel';
import { fileNameWithExtension } from '@3da/io';
import {
  collectActiveSolidMovesForBody,
  solidMovesSignature,
} from '../model/importedBodyTransforms';
import type { AppRuntime } from '../runtime';
import { getImportedBodies } from './importRegistry';
import type { ShowToast } from './projectFileActions';

let cachedStepExport: { readonly key: string; readonly file: File } | null = null;
let stepPrewarmInFlight: string | null = null;

export function collectStepHandleIds(runtime: AppRuntime): string[] {
  const doc = runtime.store.getDocument();
  const byFeature = new Map<string, boolean>();
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body' && node.sourceFeatureId) {
      byFeature.set(node.sourceFeatureId, node.visible);
    }
  }
  return [
    ...runtime.model.rebuild
      .getMeshes()
      .filter((view) => !view.featureId || byFeature.get(view.featureId) !== false)
      .map((view) => view.handleId),
    ...getImportedBodies()
      .filter((record) => {
        const node = doc.nodes[record.bodyId];
        return !(node?.kind === 'body' && !node.visible);
      })
      .map((record) => record.kernelHandleId)
      .filter((id): id is string => id !== undefined),
  ];
}

export function collectImportedStepTransforms(
  runtime: AppRuntime,
): Record<string, readonly ExportStepTransform[]> {
  const doc = runtime.store.getDocument();
  const out: Record<string, readonly ExportStepTransform[]> = {};
  for (const record of getImportedBodies()) {
    if (!record.kernelHandleId) continue;
    const moves = collectActiveSolidMovesForBody(doc, record.bodyId, record.kernelHandleId);
    if (moves.length === 0) continue;
    out[record.kernelHandleId] = moves.map((m) => ({
      deltaMm: m.deltaMm,
      ...(m.rotationDeg ? { rotationDeg: m.rotationDeg } : {}),
      ...(m.scale ? { scale: m.scale } : {}),
      ...(m.pivotMm ? { pivotMm: m.pivotMm } : {}),
    }));
  }
  return out;
}

export function stepExportCacheKey(runtime: AppRuntime, handleIds: readonly string[]): string {
  const doc = runtime.store.getDocument();
  const versions = runtime.model.rebuild
    .getMeshes()
    .map((view) => view.mesh.meshVersion ?? view.handleId);
  const moveSigs = getImportedBodies()
    .filter((record) => record.kernelHandleId !== undefined)
    .map((record) => {
      const moves = collectActiveSolidMovesForBody(
        doc,
        record.bodyId,
        record.kernelHandleId ?? record.bodyId,
      );
      return `${record.bodyId}:${solidMovesSignature(moves)}`;
    });
  return `${doc.id}|${doc.name}|${handleIds.join(',')}|${versions.join(',')}|${moveSigs.join(',')}`;
}

/** Returns the cached STEP File synchronously when it matches the active project solids. */
export function getCachedStepExport(runtime: AppRuntime): File | null {
  const handleIds = collectStepHandleIds(runtime);
  if (handleIds.length === 0) return null;
  const key = stepExportCacheKey(runtime, handleIds);
  return cachedStepExport?.key === key ? cachedStepExport.file : null;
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
  const transformsByHandle = collectImportedStepTransforms(runtime);
  const hasTransforms = Object.keys(transformsByHandle).length > 0;
  const result = await handle.kernel.exportStep(
    { handleIds, ...(hasTransforms ? { transformsByHandle } : {}) },
    { lane: 'job' },
  );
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

export function collectVisibleMeshOnlyBodyNames(doc: ProjectDocument): readonly string[] {
  const names = getMeshBodies(doc)
    .filter((b) => b.visible)
    .map((b) => b.name);
  for (const record of getImportedBodies()) {
    if (record.kernelHandleId) continue;
    const node = doc.nodes[record.bodyId];
    if (node?.kind === 'body' && !node.visible) continue;
    names.push(node?.name ?? record.fileName);
  }
  return names;
}

function summarizeMeshNames(meshNames: readonly string[], maxLen: number): string {
  const joined =
    meshNames.length <= 2
      ? meshNames.join(', ')
      : `${meshNames.slice(0, 2).join(', ')} +${String(meshNames.length - 2)}`;
  return joined.length <= maxLen ? joined : `${joined.slice(0, maxLen - 1)}…`;
}

export function formatStepPartialMeshWarning(
  _fileName: string,
  meshOnlyNames: readonly string[],
): string {
  const noun = meshOnlyNames.length === 1 ? 'body' : 'bodies';
  const preview = summarizeMeshNames(meshOnlyNames, 22);
  return `STEP skipped ${String(meshOnlyNames.length)} mesh-only ${noun} (${preview}). Export STL or 3MF.`;
}

export function showStepMissingToast(runtime: AppRuntime, showToast: ShowToast): void {
  const meshNames = collectVisibleMeshOnlyBodyNames(runtime.store.getDocument());
  if (meshNames.length > 0) {
    const preview = summarizeMeshNames(meshNames, 26);
    const verb = meshNames.length === 1 ? 'is' : 'are';
    showToast(`STEP skipped: ${preview} ${verb} mesh-only. Export STL or 3MF.`, 'warn');
    return;
  }
  showToast('STEP export needs a solid body (Extrude, imported STEP, or IGES).', 'warn');
}
