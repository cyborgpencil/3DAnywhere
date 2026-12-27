import { useCallback, useRef, useState } from 'react';
import {
  addScanNodeCommand,
  getScanNodes,
  updateScanNodeCommand,
  type NodeId,
  type ProjectDocument,
  type ScanNode,
  type ScanUnit,
} from '@3da/core';
import { isComputeJobCancelledError, type ComputeWorkerLike, type JobHandle } from '@3da/compute';
import type { ShowToast } from '../files/projectFileActions';
import type { AppRuntime } from '../runtime';
import type {
  ScanMeshData,
  ScanPointCloudData,
  ScanWorkerJobInput,
  ScanWorkerJobOutput,
} from './scanModeFeature';
import type { ScanModeFeatureModule } from './scanModeLoader';
import {
  scanAttachmentPath,
  scanOriginalAttachmentPath,
  setScanPreviewOverlay,
  upsertScanRecord,
} from './scanRegistry';

function ensureScanWorkerRegistered(runtime: AppRuntime, mod: ScanModeFeatureModule): void {
  if (runtime.compute.hasWorker(mod.SCAN_COMPUTE_JOB_KIND)) return;
  runtime.compute.registerWorker(
    mod.SCAN_COMPUTE_JOB_KIND,
    () =>
      new Worker(new URL('../../../features/scan-mode/src/scanEngine.worker.ts', import.meta.url), {
        type: 'module',
      }) as unknown as ComputeWorkerLike,
  );
}

function nextScanName(doc: ProjectDocument, fileName?: string): string {
  const num = getScanNodes(doc).length + 1;
  if (!fileName || fileName === 'sample-scan.ply') return `Scan ${String(num)}`;
  const stem = fileName
    .replace(/\.[^.]+$/, '')
    .trim()
    .slice(0, 32);
  return stem ? `Scan ${String(num)} — ${stem}` : `Scan ${String(num)}`;
}

export function persistScanCloud(
  runtime: AppRuntime,
  mod: ScanModeFeatureModule,
  scanId: NodeId,
  cloud: ScanPointCloudData,
  original?: { readonly path: string; readonly bytes: Uint8Array },
): number {
  const bin = mod.encodeScanBinary(cloud);
  upsertScanRecord(scanId, cloud, bin, original);
  const docId = runtime.store.getDocument().id;
  void runtime.storage.writeAttachment(docId, scanAttachmentPath(scanId), bin);
  if (original) {
    void runtime.storage.writeAttachment(docId, original.path, original.bytes);
  }
  return bin.byteLength;
}

export function applyScanCloudUpdate(
  runtime: AppRuntime,
  mod: ScanModeFeatureModule,
  scan: ScanNode,
  cloud: ScanPointCloudData,
  patch: Partial<ScanNode>,
  label: string,
  toast: string,
  showToast: ShowToast,
): void {
  const byteLength = persistScanCloud(runtime, mod, scan.id, cloud);
  runtime.store.dispatch(
    updateScanNodeCommand(
      scan.id,
      {
        pointCount: cloud.pointCount,
        displayedPointCount: cloud.displayedPositions.length / 3,
        hasNormals: Boolean(cloud.normals),
        hasColors: Boolean(cloud.colors),
        triangleCount: cloud.mesh ? cloud.mesh.indices.length / 3 : 0,
        boundsMm: cloud.boundsMm,
        reconstructed: Boolean(cloud.mesh),
        byteLength,
        ...patch,
      },
      label,
    ),
  );
  setScanPreviewOverlay(null);
  showToast(toast);
}

export function commitImportedScanNode(
  runtime: AppRuntime,
  mod: ScanModeFeatureModule,
  fileName: string,
  res: Extract<ScanWorkerJobOutput, { readonly op: 'parse' }>,
  rawOriginalBytes?: Uint8Array,
): { readonly scanId: NodeId; readonly cloud: ScanPointCloudData } {
  const scanId = runtime.nextId();
  const cloud = res.result.cloud;
  const shouldKeepOriginal =
    rawOriginalBytes !== undefined &&
    rawOriginalBytes.byteLength > 0 &&
    (Boolean(res.result.autoSimplified) || rawOriginalBytes.byteLength <= 32 * 1024 * 1024);
  const origPath = shouldKeepOriginal
    ? scanOriginalAttachmentPath(scanId, res.result.format)
    : undefined;
  const original =
    shouldKeepOriginal && origPath !== undefined
      ? { path: origPath, bytes: rawOriginalBytes.slice() }
      : undefined;
  const byteLength = persistScanCloud(runtime, mod, scanId, cloud, original);
  const currentDoc = runtime.store.getDocument();
  const node: ScanNode = {
    id: scanId,
    kind: 'scan',
    name: nextScanName(currentDoc, fileName),
    parentId: currentDoc.activeComponentId,
    visible: true,
    locked: false,
    fileName,
    format: res.result.format,
    sourceUnits: res.result.sourceUnits,
    scaleFactor: res.result.scaleFactor ?? 1,
    pointCount: cloud.pointCount,
    displayedPointCount: cloud.displayedPositions.length / 3,
    hasNormals: Boolean(cloud.normals),
    hasColors: Boolean(cloud.colors),
    triangleCount: cloud.mesh ? cloud.mesh.indices.length / 3 : 0,
    boundsMm: cloud.boundsMm,
    cropBoxMm: null,
    outlierSigma: null,
    decimationTargetFaces: null,
    reconstructed: Boolean(cloud.mesh),
    byteLength,
    originalPointCount: res.result.originalPointCount ?? cloud.pointCount,
    originalTriangleCount:
      res.result.originalTriangleCount ?? (cloud.mesh ? cloud.mesh.indices.length / 3 : 0),
    originalAttachmentPath: origPath,
    workingAutoSimplified: Boolean(res.result.autoSimplified),
  };
  runtime.store.dispatch(addScanNodeCommand(node));
  return { scanId, cloud };
}

export function commitDerivedScanNode(
  runtime: AppRuntime,
  mod: ScanModeFeatureModule,
  name: string,
  cloud: ScanPointCloudData,
): NodeId {
  const scanId = runtime.nextId();
  const byteLength = persistScanCloud(runtime, mod, scanId, cloud);
  const currentDoc = runtime.store.getDocument();
  const node: ScanNode = {
    id: scanId,
    kind: 'scan',
    name,
    parentId: currentDoc.activeComponentId,
    visible: true,
    locked: false,
    fileName: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.stl`,
    format: 'stl',
    sourceUnits: 'mm',
    scaleFactor: 1,
    pointCount: cloud.pointCount,
    displayedPointCount: cloud.displayedPositions.length / 3,
    hasNormals: Boolean(cloud.normals),
    hasColors: Boolean(cloud.colors),
    triangleCount: cloud.mesh ? cloud.mesh.indices.length / 3 : 0,
    boundsMm: cloud.boundsMm,
    cropBoxMm: null,
    outlierSigma: null,
    decimationTargetFaces: null,
    reconstructed: Boolean(cloud.mesh),
    byteLength,
    originalPointCount: cloud.pointCount,
    originalTriangleCount: cloud.mesh ? cloud.mesh.indices.length / 3 : 0,
    workingAutoSimplified: false,
  };
  runtime.store.dispatch(addScanNodeCommand(node));
  return scanId;
}

function cloneMeshForWorker(mesh: ScanMeshData): ScanMeshData {
  return {
    positions: mesh.positions.slice(),
    indices: mesh.indices.slice(),
    normals: mesh.normals?.slice(),
  };
}

/**
 * Clones typed-array payloads before `JobManager` transfers them to the Web Worker so live
 * `ScanRegistry` and Three.js buffers are never detached.
 */
function cloneScanWorkerInput(input: ScanWorkerJobInput): ScanWorkerJobInput {
  switch (input.op) {
    case 'parse':
      return { ...input, bytes: input.bytes.slice() };
    case 'rescale':
    case 'crop':
    case 'clean':
    case 'reconstruct':
      return {
        ...input,
        positions: input.positions.slice(),
        normals: input.normals?.slice(),
        colors: input.colors?.slice(),
        ...('mesh' in input && input.mesh ? { mesh: cloneMeshForWorker(input.mesh) } : {}),
      };
    case 'decimate':
      return {
        ...input,
        positions: input.positions.slice(),
        normals: input.normals?.slice(),
        colors: input.colors?.slice(),
        mesh: input.mesh ? cloneMeshForWorker(input.mesh) : undefined,
        originalMesh: input.originalMesh ? cloneMeshForWorker(input.originalMesh) : undefined,
      };
    case 'remesh':
      return {
        ...input,
        positions: input.positions.slice(),
        normals: input.normals?.slice(),
        colors: input.colors?.slice(),
        mesh: cloneMeshForWorker(input.mesh),
      };
    case 'deleteSelection':
    case 'clipPlane':
    case 'removeFragments':
    case 'analyzeRepair':
    case 'fillHoles':
    case 'fixNormals':
    case 'smooth':
      return { ...input, mesh: cloneMeshForWorker(input.mesh) };
    case 'fitSurface':
      return {
        ...input,
        fitInput: { ...input.fitInput, mesh: cloneMeshForWorker(input.fitInput.mesh) },
      };
    case 'trimSurface':
      return {
        ...input,
        surface: {
          ...input.surface,
          mesh: cloneMeshForWorker(input.surface.mesh),
          uvs: input.surface.uvs.slice(),
        },
      };
    case 'thickenSurface':
      return { ...input, mesh: cloneMeshForWorker(input.mesh) };
    case 'defeature':
    case 'smoothBoundary':
    case 'segmentMesh':
      return { ...input, mesh: cloneMeshForWorker(input.mesh) };
    case 'mergeScans':
      return {
        ...input,
        layers: input.layers.map((layer) => ({
          ...layer,
          mesh: cloneMeshForWorker(layer.mesh),
          positions: layer.positions?.slice(),
          normals: layer.normals?.slice(),
        })),
      };
  }
}

export function useScanWorkerRunner(
  runtime: AppRuntime,
  ensureLoaded: () => Promise<ScanModeFeatureModule>,
  showToast: ShowToast,
) {
  const [busy, setBusy] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const jobRef = useRef<JobHandle<ScanWorkerJobOutput> | null>(null);

  const cancelJob = useCallback(() => {
    jobRef.current?.cancel();
    jobRef.current = null;
    setBusy(false);
    setProgressPct(0);
  }, []);

  const runWorkerJob = useCallback(
    async (key: string, input: ScanWorkerJobInput): Promise<ScanWorkerJobOutput | null> => {
      const mod = await ensureLoaded();
      ensureScanWorkerRegistered(runtime, mod);
      cancelJob();
      setBusy(true);
      setError(null);
      setProgressPct(5);
      const handle = mod
        .createScanJobRunner(runtime.compute)
        .run(key, cloneScanWorkerInput(input), (prog) => {
          setProgressPct(prog.total > 0 ? Math.round((prog.done / prog.total) * 100) : 0);
        });
      jobRef.current = handle;
      try {
        return await handle.promise;
      } catch (err: unknown) {
        if (!isComputeJobCancelledError(err)) {
          const msg = err instanceof Error ? err.message : 'Scan operation failed.';
          setError(msg);
          showToast(msg, 'warn');
        }
        return null;
      } finally {
        if (jobRef.current === handle) jobRef.current = null;
        setBusy(false);
      }
    },
    [cancelJob, ensureLoaded, runtime, showToast],
  );

  return { busy, progressPct, error, cancelJob, runWorkerJob };
}

export type ScanImportRunner = (
  fileName: string,
  bytes: Uint8Array,
  units: ScanUnit,
) => Promise<void>;
