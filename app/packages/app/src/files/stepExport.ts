import { getMeshBodies } from '@3da/core';
import { fileNameWithExtension } from '@3da/io';
import type { AppRuntime } from '../runtime';
import { getImportedBodies } from './importRegistry';
import type { ShowToast } from './projectFileActions';

let cachedStepExport: { readonly key: string; readonly file: File } | null = null;
let stepPrewarmInFlight: string | null = null;

export function collectStepHandleIds(runtime: AppRuntime): string[] {
  return [
    ...runtime.model.rebuild.getMeshes().map((view) => view.handleId),
    ...getImportedBodies()
      .map((record) => record.kernelHandleId)
      .filter((id): id is string => id !== undefined),
  ];
}

export function stepExportCacheKey(runtime: AppRuntime, handleIds: readonly string[]): string {
  const doc = runtime.store.getDocument();
  const versions = runtime.model.rebuild
    .getMeshes()
    .map((view) => view.mesh.meshVersion ?? view.handleId);
  return `${doc.id}|${doc.name}|${handleIds.join(',')}|${versions.join(',')}`;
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

export function showStepMissingToast(runtime: AppRuntime, showToast: ShowToast): void {
  const hasMesh = getMeshBodies(runtime.store.getDocument()).length > 0;
  showToast(
    hasMesh
      ? 'STEP export only supports solid bodies (mesh bodies export as STL or 3MF).'
      : 'STEP export needs a solid body (Extrude, imported STEP, or IGES).',
    'warn',
  );
}
