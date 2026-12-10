import { useCallback, useEffect, useMemo, type ReactNode } from 'react';
import { getScanNodes, isFeatureEnabled, type ScanUnit } from '@3da/core';
import type { WorldScanCloud } from '@3da/render';
import type { LeftRailPartAction } from '@3da/ui';
import { LazyScanChrome } from './LazyScanChrome';
import { exportScanAsMeshFile } from './scanExport';
import type { ScanToolId } from './scanModeFeature';
import { loadScanModeFeature, type ScanModeFeatureModule } from './scanModeLoader';
import { getScanRecordsSnapshot, setScanPreviewOverlay } from './scanRegistry';
import {
  applyScanCloudUpdate,
  commitImportedScanNode,
  useScanWorkerRunner,
} from './scanSessionHelpers';
import {
  useScanOverlayAndSlice,
  useScanUiState,
  withScanModeScreenProps,
  type ScanModeSessionDeps,
  type ScanUiState,
} from './scanSessionHandlers';
import { useScanWorldClouds } from './scanWorldClouds';

export { withScanModeScreenProps, type ScanModeSessionDeps };

function useScanCropCleanActions(
  deps: ScanModeSessionDeps,
  s: ScanUiState,
  ensureLoaded: () => Promise<ScanModeFeatureModule>,
  runWorkerJob: ReturnType<typeof useScanWorkerRunner>['runWorkerJob'],
) {
  const { runtime, showToast } = deps;
  const applyCrop = useCallback(async () => {
    if (!s.activeScan || !s.cropBox) return;
    const rec = getScanRecordsSnapshot()[s.activeScan.id];
    if (!rec) return;
    const mod = await ensureLoaded();
    const res = await runWorkerJob(`crop:${s.activeScan.id}`, {
      op: 'crop',
      positions: rec.cloud.positions,
      normals: rec.cloud.normals,
      colors: rec.cloud.colors,
      cropBoxMm: s.cropBox,
    });
    if (res?.op !== 'crop') return;
    applyScanCloudUpdate(
      runtime,
      mod,
      s.activeScan,
      res.result.cloud,
      { cropBoxMm: s.cropBox },
      'Crop scan',
      `Cropped ${String(res.result.trimmedCount)} points`,
      showToast,
    );
  }, [ensureLoaded, runWorkerJob, runtime, s.activeScan, s.cropBox, showToast]);

  const applyClean = useCallback(async () => {
    if (!s.activeScan) return;
    const rec = getScanRecordsSnapshot()[s.activeScan.id];
    if (!rec) return;
    const mod = await ensureLoaded();
    const res = await runWorkerJob(`clean:${s.activeScan.id}`, {
      op: 'clean',
      positions: rec.cloud.positions,
      normals: rec.cloud.normals,
      colors: rec.cloud.colors,
      boundsMm: rec.cloud.boundsMm,
      sigma: s.sigma,
    });
    if (res?.op !== 'clean') return;
    applyScanCloudUpdate(
      runtime,
      mod,
      s.activeScan,
      res.result.cloud,
      { outlierSigma: s.sigma },
      'Clean scan outliers',
      `Removed ${String(res.result.removedCount)} outlier points`,
      showToast,
    );
  }, [ensureLoaded, runWorkerJob, runtime, s.activeScan, s.sigma, showToast]);

  return { applyCrop, applyClean };
}

function useScanActionHandlers(
  deps: ScanModeSessionDeps,
  s: ScanUiState,
  ensureLoaded: () => Promise<ScanModeFeatureModule>,
  runWorkerJob: ReturnType<typeof useScanWorkerRunner>['runWorkerJob'],
) {
  const { runtime, showToast } = deps;
  const importScanBytes = useCallback(
    async (fileName: string, bytes: Uint8Array, units: ScanUnit) => {
      const mod = await ensureLoaded();
      const res = await runWorkerJob(`parse:${fileName}`, { op: 'parse', fileName, bytes, units });
      if (res?.op !== 'parse') return;
      const { scanId, cloud } = commitImportedScanNode(runtime, mod, fileName, res);
      s.setSelectedScanId(scanId);
      s.setCropBox(cloud.boundsMm);
      s.setSliceOpts((cur) => ({
        ...cur,
        offsetMm: Number(((cloud.boundsMm.minZ + cloud.boundsMm.maxZ) * 0.5).toFixed(2)),
      }));
      s.setActiveTool(null);
      showToast(`Imported ${fileName} (${cloud.pointCount.toLocaleString('en-US')} pts)`);
    },
    [ensureLoaded, runWorkerJob, runtime, s, showToast],
  );

  const importSample = useCallback(
    async (units: ScanUnit) => {
      const mod = await ensureLoaded();
      await importScanBytes('sample-scan.ply', mod.buildSampleScanPly(), units);
    },
    [ensureLoaded, importScanBytes],
  );

  const cropClean = useScanCropCleanActions(deps, s, ensureLoaded, runWorkerJob);
  return { importScanBytes, importSample, ...cropClean };
}

function useScanReconAndExportHandlers(
  deps: ScanModeSessionDeps,
  s: ScanUiState,
  ensureLoaded: () => Promise<ScanModeFeatureModule>,
  runWorkerJob: ReturnType<typeof useScanWorkerRunner>['runWorkerJob'],
) {
  const { runtime, showToast } = deps;
  const applyReconstruct = useCallback(async () => {
    if (!s.activeScan) return;
    const rec = getScanRecordsSnapshot()[s.activeScan.id];
    if (!rec) return;
    const mod = await ensureLoaded();
    const res = await runWorkerJob(`reconstruct:${s.activeScan.id}`, {
      op: 'reconstruct',
      positions: rec.cloud.positions,
      normals: rec.cloud.normals,
      colors: rec.cloud.colors,
      boundsMm: rec.cloud.boundsMm,
      options: s.reconOpts,
    });
    if (res?.op !== 'reconstruct') return;
    applyScanCloudUpdate(
      runtime,
      mod,
      s.activeScan,
      res.cloud,
      { decimationTargetFaces: s.reconOpts.targetFaces },
      'Reconstruct scan surface',
      `Reconstructed ${String(res.cloud.mesh ? res.cloud.mesh.indices.length / 3 : 0)} tris`,
      showToast,
    );
  }, [ensureLoaded, runWorkerJob, runtime, s.activeScan, s.reconOpts, showToast]);

  const convertToMesh = useCallback(async () => {
    if (!s.activeScan) return;
    const rec = getScanRecordsSnapshot()[s.activeScan.id];
    if (!rec) return;
    try {
      const mod = await ensureLoaded();
      const exported = await exportScanAsMeshFile(rec.cloud, s.activeScan.name, 'stl');
      if (!rec.cloud.mesh) {
        const nextCloud = mod.buildPointCloudData(
          rec.cloud.positions,
          rec.cloud.normals,
          rec.cloud.colors,
          exported.mesh,
        );
        applyScanCloudUpdate(
          runtime,
          mod,
          s.activeScan,
          nextCloud,
          {},
          'Convert scan to mesh',
          `Exported ${exported.fileName} (${String(exported.triangleCount)} tris)`,
          showToast,
        );
      } else {
        showToast(`Exported ${exported.fileName} (${String(exported.triangleCount)} tris)`);
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Mesh export failed.', 'warn');
    }
  }, [ensureLoaded, runtime, s.activeScan, showToast]);

  return { applyReconstruct, convertToMesh };
}

function useScanMeshHandlers(
  deps: ScanModeSessionDeps,
  s: ScanUiState,
  ensureLoaded: () => Promise<ScanModeFeatureModule>,
  runWorkerJob: ReturnType<typeof useScanWorkerRunner>['runWorkerJob'],
) {
  const { runtime, showToast } = deps;
  const applyDecimateOrRemesh = useCallback(async () => {
    if (!s.activeScan) return;
    const rec = getScanRecordsSnapshot()[s.activeScan.id];
    if (!rec) return;
    const mod = await ensureLoaded();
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
      applyScanCloudUpdate(
        runtime,
        mod,
        s.activeScan,
        res.cloud,
        {},
        'Remesh scan',
        `Remeshed (${String(res.cloud.mesh ? res.cloud.mesh.indices.length / 3 : 0)} tris)`,
        showToast,
      );
      return;
    }
    const res = await runWorkerJob(`decimate:${s.activeScan.id}`, {
      op: 'decimate',
      positions: rec.cloud.positions,
      normals: rec.cloud.normals,
      colors: rec.cloud.colors,
      mesh: rec.cloud.mesh,
      targetCount: s.decimateTarget,
    });
    if (res?.op !== 'decimate') return;
    applyScanCloudUpdate(
      runtime,
      mod,
      s.activeScan,
      res.cloud,
      { decimationTargetFaces: s.decimateTarget },
      'Decimate scan',
      res.cloud.mesh
        ? `Decimated mesh to ${String(res.cloud.mesh.indices.length / 3)} tris`
        : `Downsampled to ${String(res.cloud.pointCount)} pts`,
      showToast,
    );
  }, [
    ensureLoaded,
    runWorkerJob,
    runtime,
    s.activeScan,
    s.activeTool,
    s.decimateTarget,
    s.remeshEdgeMm,
    showToast,
  ]);

  return {
    applyDecimateOrRemesh,
    ...useScanReconAndExportHandlers(deps, s, ensureLoaded, runWorkerJob),
  };
}

function buildLazyScanChromeProps(
  s: ScanUiState,
  runner: ReturnType<typeof useScanWorkerRunner>,
  actions: ReturnType<typeof useScanActionHandlers>,
  meshOps: ReturnType<typeof useScanMeshHandlers>,
  sliceLoopCount: number,
  sendSliceToSketch: () => void,
) {
  return {
    activeTool: s.activeTool,
    activeScan: s.activeScan,
    cropBox: s.cropBox ?? s.activeScan?.boundsMm ?? null,
    sigma: s.sigma,
    decimateTarget: s.decimateTarget,
    remeshEdgeMm: s.remeshEdgeMm,
    reconOpts: s.reconOpts,
    sliceOpts: s.sliceOpts,
    sliceLoopCount,
    busy: runner.busy,
    progressPct: runner.progressPct,
    error: runner.error,
    onImportBytes: (name: string, bytes: Uint8Array, units: ScanUnit) => {
      void actions.importScanBytes(name, bytes, units);
    },
    onImportSample: (units: ScanUnit) => {
      void actions.importSample(units);
    },
    onSwitchTool: s.setActiveTool,
    onChangeCropBox: s.setCropBox,
    onChangeSigma: s.setSigma,
    onResetCropBox: () => {
      if (s.activeScan) s.setCropBox(s.activeScan.boundsMm);
    },
    onApplyCrop: () => {
      void actions.applyCrop();
    },
    onApplyClean: () => {
      void actions.applyClean();
    },
    onChangeDecimateTarget: s.setDecimateTarget,
    onChangeRemeshEdgeMm: s.setRemeshEdgeMm,
    onApplyDecimateOrRemesh: () => {
      void meshOps.applyDecimateOrRemesh();
    },
    onChangeReconOpts: s.setReconOpts,
    onApplyReconstruct: () => {
      void meshOps.applyReconstruct();
    },
    onChangeSliceOpts: s.setSliceOpts,
    onSendSliceToSketch: sendSliceToSketch,
    onCancelJob: runner.cancelJob,
    onClose: () => {
      s.setActiveTool(null);
    },
  };
}

function useScanSessionChrome(
  s: ScanUiState,
  runner: ReturnType<typeof useScanWorkerRunner>,
  actions: ReturnType<typeof useScanActionHandlers>,
  meshOps: ReturnType<typeof useScanMeshHandlers>,
  sliceResult: ReturnType<typeof useScanOverlayAndSlice>['sliceResult'],
  sendSliceToSketch: () => void,
  openTool: (tool: ScanToolId) => void,
) {
  const railActions = useMemo<readonly LeftRailPartAction[]>(() => {
    if (!s.feature) return [];
    const rec = s.activeScan ? getScanRecordsSnapshot()[s.activeScan.id] : undefined;
    return s.feature.buildScanModeRailActions({
      activeTool: s.activeTool,
      hasScan: Boolean(s.activeScan),
      hasMesh: Boolean(s.activeScan?.reconstructed || rec?.cloud.mesh),
      onOpenImport: () => {
        openTool('import');
      },
      onOpenCrop: () => {
        openTool('crop');
      },
      onOpenClean: () => {
        openTool('clean');
      },
      onOpenDecimate: () => {
        openTool('decimate');
      },
      onOpenRemesh: () => {
        openTool('remesh');
      },
      onOpenReconstruct: () => {
        openTool('reconstruct');
      },
      onOpenSlice: () => {
        openTool('slice');
      },
      onConvertToMesh: () => {
        void meshOps.convertToMesh();
      },
    });
  }, [meshOps, openTool, s.activeScan, s.activeTool, s.feature]);

  const renderChrome = useCallback(
    (): ReactNode =>
      s.active ? (
        <LazyScanChrome
          {...buildLazyScanChromeProps(
            s,
            runner,
            actions,
            meshOps,
            sliceResult?.loops2D.length ?? 0,
            sendSliceToSketch,
          )}
        />
      ) : null,
    [actions, meshOps, runner, s, sendSliceToSketch, sliceResult],
  );

  return { railActions, renderChrome };
}

export function useScanModeSession(deps: ScanModeSessionDeps) {
  const { runtime, doc, showToast } = deps;
  const s = useScanUiState(doc);
  const worldClouds: readonly WorldScanCloud[] = useScanWorldClouds(doc);

  const ensureLoaded = useCallback(async () => {
    if (s.feature) return s.feature;
    const loaded = await loadScanModeFeature();
    s.setFeature(loaded);
    return loaded;
  }, [s]);

  const runner = useScanWorkerRunner(runtime, ensureLoaded, showToast);

  const exit = useCallback(() => {
    runner.cancelJob();
    setScanPreviewOverlay(null);
    s.setActiveTool(null);
    s.setActive(false);
  }, [runner, s]);

  const enter = useCallback(
    async (tool?: ScanToolId) => {
      if (!isFeatureEnabled('scanMode')) return;
      s.setActive(true);
      await ensureLoaded();
      if (tool) s.setActiveTool(tool);
      else if (getScanNodes(runtime.store.getDocument()).length === 0) s.setActiveTool('import');
    },
    [ensureLoaded, runtime.store, s],
  );

  useEffect(
    () =>
      runtime.modeHost.registerSlot({
        id: 'scan-session',
        modeId: 'scan',
        isActive: () => s.active,
        cancel: exit,
      }),
    [exit, runtime.modeHost, s.active],
  );

  const actions = useScanActionHandlers(deps, s, ensureLoaded, runner.runWorkerJob);
  const meshOps = useScanMeshHandlers(deps, s, ensureLoaded, runner.runWorkerJob);
  const { sliceResult, sendSliceToSketch } = useScanOverlayAndSlice(deps, s, exit);

  const openTool = useCallback(
    (tool: ScanToolId) => {
      const scan = s.activeScan;
      if (tool === 'crop' && scan) {
        s.setCropBox(scan.cropBoxMm ?? scan.boundsMm);
      }
      if (tool === 'slice' && scan) {
        s.setSliceOpts((cur) => ({
          ...cur,
          offsetMm: Number(((scan.boundsMm.minZ + scan.boundsMm.maxZ) * 0.5).toFixed(2)),
        }));
      }
      s.setActiveTool((cur) => (cur === tool ? null : tool));
    },
    [s],
  );

  const { railActions, renderChrome } = useScanSessionChrome(
    s,
    runner,
    actions,
    meshOps,
    sliceResult,
    sendSliceToSketch,
    openTool,
  );

  return {
    active: s.active,
    activeTool: s.activeTool,
    activeScan: s.activeScan,
    worldClouds,
    railActions,
    enter,
    exit,
    openTool,
    renderChrome,
  };
}

export type ScanModeSession = ReturnType<typeof useScanModeSession>;
