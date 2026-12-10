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
  ScanPointCloudData,
  ScanWorkerJobInput,
  ScanWorkerJobOutput,
} from './scanModeFeature';
import type { ScanModeFeatureModule } from './scanModeLoader';
import { scanAttachmentPath, setScanPreviewOverlay, upsertScanRecord } from './scanRegistry';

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

function nextScanName(doc: ProjectDocument): string {
  return `Scan ${String(getScanNodes(doc).length + 1)}`;
}

export function persistScanCloud(
  runtime: AppRuntime,
  mod: ScanModeFeatureModule,
  scanId: NodeId,
  cloud: ScanPointCloudData,
): number {
  const bin = mod.encodeScanBinary(cloud);
  upsertScanRecord(scanId, cloud, bin);
  void runtime.storage.writeAttachment(
    runtime.store.getDocument().id,
    scanAttachmentPath(scanId),
    bin,
  );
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
): { readonly scanId: NodeId; readonly cloud: ScanPointCloudData } {
  const scanId = runtime.nextId();
  const cloud = res.result.cloud;
  const byteLength = persistScanCloud(runtime, mod, scanId, cloud);
  const currentDoc = runtime.store.getDocument();
  const node: ScanNode = {
    id: scanId,
    kind: 'scan',
    name: nextScanName(currentDoc),
    parentId: currentDoc.activeComponentId,
    visible: true,
    locked: false,
    fileName,
    format: res.result.format,
    sourceUnits: res.result.sourceUnits,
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
  };
  runtime.store.dispatch(addScanNodeCommand(node));
  return { scanId, cloud };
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
      const handle = mod.createScanJobRunner(runtime.compute).run(key, input, (prog) => {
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
