import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  getScanNodes,
  type FeatureHostContext,
  type NodeId,
  type ProjectDocument,
  type ScanCropBoxMm,
  type ScanNode,
  type ScanUnit,
} from '@3da/core';
import type { LeftRailPartAction } from '@3da/ui';
import type { ScanToolId } from './scanModeTools';
import type { ScanReconstructOptions, ScanSliceOptions, ScanSliceResult } from './scanTypes';
import {
  buildLazyScanChromeProps,
  type ScanModeFeatureApi,
  type ScanSessionBridge,
  type ScanSessionUiState,
  type ScanWorkerRunnerSlice,
} from './scanSessionBridge';

export type {
  ScanChromeRenderProps,
  ScanModeFeatureApi,
  ScanPreviewOverlaySpec,
  ScanSessionBridge,
  ScanSessionUiState,
  ScanWorkerRunnerSlice,
} from './scanSessionBridge';

/** Feature-owned Scan Mode UI state hook. */
export function useScanSessionState(deps: {
  readonly doc: ProjectDocument;
  readonly loadFeature: () => Promise<ScanModeFeatureApi>;
  readonly getLoadedFeature: () => ScanModeFeatureApi | null;
}): ScanSessionUiState {
  const { doc, loadFeature, getLoadedFeature } = deps;
  const [active, setActive] = useState(false);
  const [feature, setFeature] = useState<ScanModeFeatureApi | null>(() => getLoadedFeature());
  const [activeTool, setActiveTool] = useState<ScanToolId | null>(null);
  const [selectedScanId, setSelectedScanId] = useState<NodeId | null>(null);
  const [cropBox, setCropBox] = useState<ScanCropBoxMm | null>(null);
  const [sigma, setSigma] = useState(2.0);
  const [decimateTarget, setDecimateTarget] = useState(250);
  const [remeshEdgeMm, setRemeshEdgeMm] = useState(4.0);
  const [reconOpts, setReconOpts] = useState<ScanReconstructOptions>({
    method: 'sdf',
    targetFaces: 25_000,
    depth: 6,
  });
  const [sliceOpts, setSliceOpts] = useState<ScanSliceOptions>({
    plane: 'XY',
    offsetMm: 15,
    flip: false,
  });

  const scanNodes = useMemo(() => getScanNodes(doc), [doc]);
  const activeScan: ScanNode | null = useMemo(() => {
    if (selectedScanId) {
      const hit = scanNodes.find((n) => n.id === selectedScanId);
      if (hit) return hit;
    }
    return scanNodes[scanNodes.length - 1] ?? null;
  }, [scanNodes, selectedScanId]);

  const ensureLoaded = useCallback(async () => {
    if (feature) return feature;
    const loaded = await loadFeature();
    setFeature(loaded);
    return loaded;
  }, [feature, loadFeature]);

  return {
    active,
    setActive,
    feature,
    setFeature,
    ensureLoaded,
    activeTool,
    setActiveTool,
    setSelectedScanId,
    cropBox,
    setCropBox,
    sigma,
    setSigma,
    decimateTarget,
    setDecimateTarget,
    remeshEdgeMm,
    setRemeshEdgeMm,
    reconOpts,
    setReconOpts,
    sliceOpts,
    setSliceOpts,
    activeScan,
  };
}

function useScanOverlayAndSlice(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  exit: () => void,
) {
  const sliceResult: ScanSliceResult | null = useMemo(() => {
    if (!s.active || s.activeTool !== 'slice' || !s.activeScan || !s.feature) return null;
    const rec = bridge.getScanRecord(s.activeScan);
    if (!rec) return null;
    return s.feature.computeSectionSlice(rec.cloud, s.sliceOpts);
  }, [bridge, s.active, s.activeScan, s.activeTool, s.feature, s.sliceOpts]);

  useEffect(() => {
    if (!s.active || !s.activeScan) return;
    if (s.activeTool === 'crop') {
      bridge.setPreviewOverlay({
        scanId: s.activeScan.id,
        cropBox: s.cropBox ?? s.activeScan.boundsMm,
      });
    } else if (s.activeTool === 'slice' && sliceResult) {
      bridge.setPreviewOverlay({
        scanId: s.activeScan.id,
        sectionSlice: {
          plane: sliceResult.plane,
          offsetMm: sliceResult.offsetMm,
          boundsMm: s.activeScan.boundsMm,
          loops: sliceResult.loops3D,
        },
      });
    } else {
      bridge.setPreviewOverlay(null);
    }
  }, [bridge, s.active, s.activeScan, s.activeTool, s.cropBox, sliceResult]);

  const sendSliceToSketch = useCallback(() => {
    if (!s.feature || !sliceResult || sliceResult.loops2D.length === 0) return;
    const { commands, sketchId } = s.feature.buildSliceSketchCommands(
      host.document.getDocument(),
      sliceResult,
      host.document.nextId,
    );
    host.document.store.dispatchBatch('Slice scan to sketch', commands);
    exit();
    bridge.exitToSketch(sketchId);
    host.toast.show(`Created sketch with ${String(sliceResult.loops2D.length)} closed loop(s)`);
  }, [bridge, exit, host.document, host.toast, s.feature, sliceResult]);

  return { sliceResult, sendSliceToSketch };
}

function useScanCropCleanActions(
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  runWorkerJob: ScanWorkerRunnerSlice['runWorkerJob'],
) {
  const applyCrop = useCallback(async () => {
    if (!s.activeScan || !s.cropBox) return;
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
  }, [bridge, runWorkerJob, s]);

  const applyClean = useCallback(async () => {
    if (!s.activeScan) return;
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
  }, [bridge, runWorkerJob, s]);

  return { applyCrop, applyClean };
}

function useScanDecimateAndRemesh(
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  runWorkerJob: ScanWorkerRunnerSlice['runWorkerJob'],
) {
  return useCallback(async () => {
    if (!s.activeScan) return;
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
    const res = await runWorkerJob(`decimate:${s.activeScan.id}`, {
      op: 'decimate',
      positions: rec.cloud.positions,
      normals: rec.cloud.normals,
      colors: rec.cloud.colors,
      mesh: rec.cloud.mesh,
      targetCount: s.decimateTarget,
    });
    if (res?.op !== 'decimate') return;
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
  }, [bridge, runWorkerJob, s]);
}

function useScanReconAndConvert(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  runWorkerJob: ScanWorkerRunnerSlice['runWorkerJob'],
) {
  const applyReconstruct = useCallback(async () => {
    if (!s.activeScan) return;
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
  }, [bridge, runWorkerJob, s]);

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

function useScanModeLifecycle(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  runner: ScanWorkerRunnerSlice,
) {
  const exit = useCallback(() => {
    runner.cancelJob();
    bridge.setPreviewOverlay(null);
    s.setActiveTool(null);
    s.setActive(false);
  }, [bridge, runner, s]);

  const enter = useCallback(
    async (tool?: ScanToolId) => {
      s.setActive(true);
      await s.ensureLoaded();
      if (tool) s.setActiveTool(tool);
      else if (getScanNodes(host.document.getDocument()).length === 0) s.setActiveTool('import');
    },
    [host.document, s],
  );

  useEffect(
    () =>
      host.modeHost.registerSlot({
        id: 'scan-session',
        modeId: 'scan',
        isActive: () => s.active,
        cancel: exit,
      }),
    [exit, host.modeHost, s.active],
  );

  const importScanBytes = useCallback(
    async (fileName: string, bytes: Uint8Array, units: ScanUnit) => {
      const mod = await s.ensureLoaded();
      const res = await runner.runWorkerJob(`parse:${fileName}`, {
        op: 'parse',
        fileName,
        bytes,
        units,
      });
      if (res?.op !== 'parse') return;
      const { scanId, cloud } = bridge.commitImportedScan(mod, fileName, res);
      s.setSelectedScanId(scanId);
      s.setCropBox(cloud.boundsMm);
      s.setSliceOpts((cur) => ({
        ...cur,
        offsetMm: Number(((cloud.boundsMm.minZ + cloud.boundsMm.maxZ) * 0.5).toFixed(2)),
      }));
      s.setActiveTool(null);
      host.toast.show(`Imported ${fileName} (${cloud.pointCount.toLocaleString('en-US')} pts)`);
    },
    [bridge, host.toast, runner, s],
  );

  const importSample = useCallback(
    async (units: ScanUnit) => {
      const mod = await s.ensureLoaded();
      await importScanBytes('sample-scan.ply', mod.buildSampleScanPly(), units);
    },
    [importScanBytes, s],
  );

  return { exit, enter, importScanBytes, importSample };
}

function useScanRailAndChrome(deps: {
  readonly bridge: ScanSessionBridge;
  readonly s: ScanSessionUiState;
  readonly runner: ScanWorkerRunnerSlice;
  readonly openTool: (tool: ScanToolId) => void;
  readonly convertToMesh: () => Promise<void>;
  readonly sliceLoopCount: number;
  readonly sendSliceToSketch: () => void;
  readonly actions: {
    readonly importScanBytes: (name: string, bytes: Uint8Array, units: ScanUnit) => Promise<void>;
    readonly importSample: (units: ScanUnit) => Promise<void>;
    readonly applyCrop: () => Promise<void>;
    readonly applyClean: () => Promise<void>;
    readonly applyDecimateOrRemesh: () => Promise<void>;
    readonly applyReconstruct: () => Promise<void>;
  };
}) {
  const { bridge, s, runner, openTool, convertToMesh, sliceLoopCount, sendSliceToSketch, actions } =
    deps;
  const railActions = useMemo<readonly LeftRailPartAction[]>(() => {
    if (!s.feature) return [];
    const rec = s.activeScan ? bridge.getScanRecord(s.activeScan) : undefined;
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
        void convertToMesh();
      },
    });
  }, [bridge, convertToMesh, openTool, s.activeScan, s.activeTool, s.feature]);

  const renderChrome = useCallback(
    (): ReactNode =>
      s.active
        ? bridge.renderChrome(
            buildLazyScanChromeProps(s, runner, actions, sliceLoopCount, sendSliceToSketch),
          )
        : null,
    [actions, bridge, runner, s, sendSliceToSketch, sliceLoopCount],
  );

  return { railActions, renderChrome };
}

export type ScanFeatureSessionDeps = {
  readonly host: FeatureHostContext;
  readonly state: ScanSessionUiState;
  readonly runner: ScanWorkerRunnerSlice;
  readonly bridge: ScanSessionBridge;
};

/** Feature-owned Scan Mode (`Alt+5`) session hook using `FeatureHostContext`. */
export function useScanModeSession(deps: ScanFeatureSessionDeps) {
  const { host, state: s, runner, bridge } = deps;
  const { exit, enter, importScanBytes, importSample } = useScanModeLifecycle(
    host,
    bridge,
    s,
    runner,
  );
  const { applyCrop, applyClean } = useScanCropCleanActions(bridge, s, runner.runWorkerJob);
  const applyDecimateOrRemesh = useScanDecimateAndRemesh(bridge, s, runner.runWorkerJob);
  const { applyReconstruct, convertToMesh } = useScanReconAndConvert(
    host,
    bridge,
    s,
    runner.runWorkerJob,
  );
  const { sliceResult, sendSliceToSketch } = useScanOverlayAndSlice(host, bridge, s, exit);

  const openTool = useCallback(
    (tool: ScanToolId) => {
      const scan = s.activeScan;
      if (tool === 'crop' && scan) s.setCropBox(scan.cropBoxMm ?? scan.boundsMm);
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

  const actions = useMemo(
    () => ({
      importScanBytes,
      importSample,
      applyCrop,
      applyClean,
      applyDecimateOrRemesh,
      applyReconstruct,
    }),
    [applyClean, applyCrop, applyDecimateOrRemesh, applyReconstruct, importSample, importScanBytes],
  );

  const { railActions, renderChrome } = useScanRailAndChrome({
    bridge,
    s,
    runner,
    openTool,
    convertToMesh,
    sliceLoopCount: sliceResult?.loops2D.length ?? 0,
    sendSliceToSketch,
    actions,
  });

  return {
    active: s.active,
    activeTool: s.activeTool,
    activeScan: s.activeScan,
    worldClouds: bridge.worldClouds,
    railActions,
    enter,
    exit,
    openTool,
    renderChrome,
  };
}
