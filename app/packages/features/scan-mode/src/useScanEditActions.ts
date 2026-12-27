import { useCallback } from 'react';
import type { FeatureHostContext } from '@3da/core';
import type { ScanCleanupStateSlice } from './scanCleanupState';
import type {
  ScanSessionBridge,
  ScanSessionUiState,
  ScanWorkerRunnerSlice,
} from './scanSessionBridge';

export function useScanCropCleanActions(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  runWorkerJob: ScanWorkerRunnerSlice['runWorkerJob'],
) {
  const applyCrop = useCallback(async () => {
    if (!s.activeScan || !s.cropBox) return;
    if (s.activeScan.locked) {
      host.toast.show('Unlock scan before editing.', 'warn');
      return;
    }
    const rec = bridge.getScanRecord(s.activeScan);
    if (!rec) return;
    const mod = await s.ensureLoaded();
    const res = await runWorkerJob(`crop:${s.activeScan.id}`, {
      op: 'crop',
      positions: rec.cloud.positions,
      normals: rec.cloud.normals,
      colors: rec.cloud.colors,
      cropBoxMm: s.cropBox,
    });
    if (res?.op !== 'crop') return;
    bridge.applyCloudUpdate(
      mod,
      s.activeScan,
      res.result.cloud,
      { cropBoxMm: s.cropBox },
      'Crop scan',
      `Cropped ${String(res.result.trimmedCount)} points`,
    );
  }, [bridge, host.toast, runWorkerJob, s]);

  const applyClean = useCallback(async () => {
    if (!s.activeScan) return;
    if (s.activeScan.locked) {
      host.toast.show('Unlock scan before editing.', 'warn');
      return;
    }
    const rec = bridge.getScanRecord(s.activeScan);
    if (!rec) return;
    const mod = await s.ensureLoaded();
    const res = await runWorkerJob(`clean:${s.activeScan.id}`, {
      op: 'clean',
      positions: rec.cloud.positions,
      normals: rec.cloud.normals,
      colors: rec.cloud.colors,
      boundsMm: rec.cloud.boundsMm,
      sigma: s.sigma,
    });
    if (res?.op !== 'clean') return;
    bridge.applyCloudUpdate(
      mod,
      s.activeScan,
      res.result.cloud,
      { outlierSigma: s.sigma },
      'Clean scan outliers',
      `Removed ${String(res.result.removedCount)} outlier points`,
    );
  }, [bridge, host.toast, runWorkerJob, s]);

  return { applyCrop, applyClean };
}

export function useScanDecimateAndRemesh(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  runWorkerJob: ScanWorkerRunnerSlice['runWorkerJob'],
  cleanup?: ScanCleanupStateSlice,
) {
  return useCallback(async () => {
    if (!s.activeScan) return;
    if (s.activeScan.locked) {
      host.toast.show('Unlock scan before editing.', 'warn');
      return;
    }
    const rec = bridge.getScanRecord(s.activeScan);
    if (!rec) return;
    const mod = await s.ensureLoaded();
    if (s.activeTool === 'remesh' && rec.cloud.mesh) {
      const res = await runWorkerJob(`remesh:${s.activeScan.id}`, {
        op: 'remesh',
        positions: rec.cloud.positions,
        normals: rec.cloud.normals,
        colors: rec.cloud.colors,
        mesh: rec.cloud.mesh,
        targetEdgeMm: s.remeshEdgeMm,
        iterations: 2,
      });
      if (res?.op !== 'remesh') return;
      bridge.applyCloudUpdate(
        mod,
        s.activeScan,
        res.cloud,
        {},
        'Remesh scan',
        `Remeshed (${String(res.cloud.mesh ? res.cloud.mesh.indices.length / 3 : 0)} tris)`,
      );
      return;
    }
    const res = await runWorkerJob(`decimate:${s.activeScan.id}:${String(Date.now())}`, {
      op: 'decimate',
      positions: rec.cloud.positions,
      normals: rec.cloud.normals,
      colors: rec.cloud.colors,
      mesh: rec.cloud.mesh,
      targetCount: s.decimateTarget,
      toleranceMm: cleanup?.decimateToleranceMm,
    });
    if (res?.op !== 'decimate') return;
    if (cleanup) {
      cleanup.setDecimateDeviation(res.deviation ?? null);
      cleanup.setDecimatePreviewTris(null);
    }
    bridge.applyCloudUpdate(
      mod,
      s.activeScan,
      res.cloud,
      { decimationTargetFaces: s.decimateTarget },
      'Decimate scan',
      res.cloud.mesh
        ? `Decimated mesh to ${String(res.cloud.mesh.indices.length / 3)} tris`
        : `Downsampled to ${String(res.cloud.pointCount)} pts`,
    );
  }, [bridge, cleanup, host.toast, runWorkerJob, s]);
}

export function useScanReconAndConvert(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  runWorkerJob: ScanWorkerRunnerSlice['runWorkerJob'],
) {
  const applyReconstruct = useCallback(async () => {
    if (!s.activeScan) return;
    if (s.activeScan.locked) {
      host.toast.show('Unlock scan before editing.', 'warn');
      return;
    }
    const rec = bridge.getScanRecord(s.activeScan);
    if (!rec) return;
    const mod = await s.ensureLoaded();
    const res = await runWorkerJob(`reconstruct:${s.activeScan.id}`, {
      op: 'reconstruct',
      positions: rec.cloud.positions,
      normals: rec.cloud.normals,
      colors: rec.cloud.colors,
      boundsMm: rec.cloud.boundsMm,
      options: s.reconOpts,
    });
    if (res?.op !== 'reconstruct') return;
    bridge.applyCloudUpdate(
      mod,
      s.activeScan,
      res.cloud,
      { decimationTargetFaces: s.reconOpts.targetFaces },
      'Reconstruct scan surface',
      `Reconstructed ${String(res.cloud.mesh ? res.cloud.mesh.indices.length / 3 : 0)} tris`,
    );
  }, [bridge, host.toast, runWorkerJob, s]);

  const convertToMesh = useCallback(async () => {
    if (!s.activeScan) return;
    const rec = bridge.getScanRecord(s.activeScan);
    if (!rec) return;
    try {
      const [mod, exported] = await Promise.all([
        s.ensureLoaded(),
        bridge.exportScanAsMeshFile(rec.cloud, s.activeScan.name, 'stl'),
      ]);
      if (!rec.cloud.mesh) {
        const nextCloud = mod.buildPointCloudData(
          rec.cloud.positions,
          rec.cloud.normals,
          rec.cloud.colors,
          exported.mesh,
        );
        bridge.applyCloudUpdate(
          mod,
          s.activeScan,
          nextCloud,
          {},
          'Convert scan to mesh',
          `Exported ${exported.fileName} (${String(exported.triangleCount)} tris)`,
        );
      } else {
        host.toast.show(`Exported ${exported.fileName} (${String(exported.triangleCount)} tris)`);
      }
    } catch (err: unknown) {
      host.toast.show(err instanceof Error ? err.message : 'Mesh export failed.', 'warn');
    }
  }, [bridge, host.toast, s]);

  return { applyReconstruct, convertToMesh };
}
