import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getScanNodes,
  type FeatureHostContext,
  type NodeId,
  type ProjectDocument,
  type ScanCropBoxMm,
  type ScanNode,
  type ScanUnit,
} from '@3da/core';
import { buildEnrichedScanChromeProps } from './buildScanChromeProps';
import type { ScanToolId } from './scanModeTools';
import {
  type ScanModeFeatureApi,
  type ScanSessionBridge,
  type ScanSessionUiState,
  type ScanWorkerRunnerSlice,
} from './scanSessionBridge';
import type { ScanReconstructOptions, ScanSliceOptions, ScanSliceResult } from './scanTypes';
import type { ScanImportFileEntry } from './ui/ScanImportPanel';
import { useScanAlignMeasureActions } from './useScanAlignMeasureActions';
import { useScanSurfaceActions } from './useScanSurfaceActions';
import { useScanPhase3FitActions } from './useScanPhase3FitActions';
import { useScanCleanupActions, useScanCleanupState } from './useScanCleanupActions';
import {
  useScanCropCleanActions,
  useScanDecimateAndRemesh,
  useScanReconAndConvert,
} from './useScanEditActions';
import {
  useScanLayerActions,
  useScanRailAndChrome,
  useScanViewportRayPicker,
} from './useScanLayerActions';

const SCAN_UNIT_MM: Readonly<Record<ScanUnit, number>> = { mm: 1, cm: 10, m: 1000, in: 25.4 };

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

  const scans = useMemo(() => getScanNodes(doc), [doc]);
  const referenceVisibleInPart = doc.scanRe?.referenceVisibleInPart ?? true;
  const activeScan: ScanNode | null = useMemo(() => {
    if (selectedScanId) {
      const hit = scans.find((n) => n.id === selectedScanId);
      if (hit) return hit;
    }
    return scans[scans.length - 1] ?? null;
  }, [scans, selectedScanId]);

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
    scans,
    referenceVisibleInPart,
    activeScan,
  };
}

type SliceComputeInputs = Pick<
  ScanSessionUiState,
  'active' | 'activeTool' | 'activeScan' | 'feature' | 'sliceOpts' | 'scans'
>;

function computeActiveSliceResult(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: SliceComputeInputs,
): ScanSliceResult | null {
  if (
    !s.active ||
    (s.activeTool !== 'slice' && s.activeTool !== 'sketch-fit') ||
    !s.activeScan ||
    !s.feature
  )
    return null;
  const doc = host.document.getDocument();
  const selSet = s.sliceOpts.selectionSetId
    ? doc.scanRe?.selections?.find((x) => x.id === s.sliceOpts.selectionSetId)
    : undefined;
  const filter = selSet ? new Set(selSet.triangleIndices) : undefined;
  if (s.sliceOpts.includeAllVisibleScans && s.feature.computeMultiScanSectionSlice) {
    const entries = s.scans
      .filter((sc) => sc.visible)
      .flatMap((sc) => {
        const rec = bridge.getScanRecord(sc);
        if (!rec) return [];
        return [
          {
            scanId: sc.id,
            cloud: rec.cloud,
            transform: sc.transform,
            colorHex: sc.colorHex,
            triangleFilter: sc.id === s.activeScan?.id ? filter : undefined,
          },
        ];
      });
    if (entries.length > 0) {
      return s.feature.computeMultiScanSectionSlice(entries, s.sliceOpts);
    }
  }
  const rec = bridge.getScanRecord(s.activeScan);
  if (!rec) return null;
  return s.feature.computeSectionSlice(rec.cloud, s.sliceOpts, s.activeScan.transform, filter);
}

function useScanOverlayAndSlice(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  exit: () => void,
) {
  const bridgeRef = useRef(bridge);
  bridgeRef.current = bridge;

  const sliceResult = useMemo(
    () =>
      computeActiveSliceResult(host, bridgeRef.current, {
        active: s.active,
        activeTool: s.activeTool,
        activeScan: s.activeScan,
        feature: s.feature,
        sliceOpts: s.sliceOpts,
        scans: s.scans,
      }),
    [host, s.active, s.activeScan, s.activeTool, s.feature, s.scans, s.sliceOpts],
  );

  useEffect(() => {
    if (!s.active || !s.activeScan) return;
    if (s.activeTool === 'crop') {
      bridgeRef.current.setPreviewOverlay({
        scanId: s.activeScan.id,
        cropBox: s.cropBox ?? s.activeScan.boundsMm,
      });
    } else if (s.activeTool === 'slice' && sliceResult) {
      bridgeRef.current.setPreviewOverlay({
        scanId: s.activeScan.id,
        sectionSlice: {
          plane: sliceResult.plane,
          offsetMm: sliceResult.offsetMm,
          boundsMm: s.activeScan.boundsMm,
          loops: sliceResult.loops3D,
        },
      });
    } else if (s.activeTool !== 'select' && s.activeTool !== 'clean' && s.activeTool !== 'repair') {
      bridgeRef.current.setPreviewOverlay(null);
    }
  }, [s.active, s.activeScan, s.activeTool, s.cropBox, sliceResult]);

  const sendSliceToSketch = useCallback(() => {
    if (!s.feature || !sliceResult) return;
    const total = sliceResult.loops2D.length + (sliceResult.openChains2D?.length ?? 0);
    if (total === 0) return;
    const { commands, sketchId } = s.feature.buildSliceSketchCommands(
      host.document.getDocument(),
      sliceResult,
      host.document.nextId,
      'Scan Slice Sketch',
      s.activeScan ? { scanId: s.activeScan.id } : undefined,
    );
    host.document.store.dispatchBatch('Slice scan to sketch', commands);
    exit();
    bridgeRef.current.exitToSketch(sketchId);
    const openN = sliceResult.openChains2D?.length ?? 0;
    const openTxt = openN > 0 ? ` and ${String(openN)} open chain(s)` : '';
    host.toast.show(`Created sketch with ${String(sliceResult.loops2D.length)} loop(s)${openTxt}`);
  }, [exit, host.document, host.toast, s.activeScan, s.feature, sliceResult]);

  return { sliceResult, sendSliceToSketch };
}

function useScanConfirmUnitsAction(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  runner: ScanWorkerRunnerSlice,
) {
  return useCallback(
    async (units: ScanUnit, scaleFactor: number) => {
      const scan = s.activeScan;
      if (!scan) return;
      if (scan.locked) {
        host.toast.show('Unlock scan before editing.', 'warn');
        return;
      }
      const rec = bridge.getScanRecord(scan);
      if (!rec) return;
      const prevScaleMm = SCAN_UNIT_MM[scan.sourceUnits] * (scan.scaleFactor ?? 1);
      const safeFactor = Number.isFinite(scaleFactor) && scaleFactor > 0 ? scaleFactor : 1;
      const factor = (SCAN_UNIT_MM[units] * safeFactor) / (prevScaleMm || 1);
      const mod = await s.ensureLoaded();
      const res = await runner.runWorkerJob(`rescale:${scan.id}`, {
        op: 'rescale',
        positions: rec.cloud.positions,
        normals: rec.cloud.normals,
        colors: rec.cloud.colors,
        mesh: rec.cloud.mesh,
        factor,
      });
      if (res?.op !== 'rescale') return;
      bridge.applyCloudUpdate(
        mod,
        scan,
        res.cloud,
        { sourceUnits: units, scaleFactor, cropBoxMm: null },
        'Confirm scan units and scale',
        `Updated ${scan.name} (${units}, ×${String(scaleFactor)})`,
      );
      s.setCropBox(res.cloud.boundsMm);
    },
    [bridge, host.toast, runner, s],
  );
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
    async (fileName: string, bytes: Uint8Array, units: ScanUnit, scaleFactor = 1) => {
      const mod = await s.ensureLoaded();
      const res = await runner.runWorkerJob(`parse:${fileName}`, {
        op: 'parse',
        fileName,
        bytes,
        units,
        scaleFactor,
      });
      if (res?.op !== 'parse') return;
      const { scanId, cloud } = bridge.commitImportedScan(mod, fileName, res, bytes);
      s.setSelectedScanId(scanId);
      s.setCropBox(cloud.boundsMm);
      s.setSliceOpts((cur) => ({
        ...cur,
        offsetMm: Number(((cloud.boundsMm.minZ + cloud.boundsMm.maxZ) * 0.5).toFixed(2)),
      }));
      s.setActiveTool(null);
      const simpNote = res.result.autoSimplified ? ' (auto-simplified; original kept)' : '';
      host.toast.show(
        `Imported ${fileName} (${cloud.pointCount.toLocaleString('en-US')} pts)${simpNote}`,
      );
    },
    [bridge, host.toast, runner, s],
  );
  const importScanFiles = useCallback(
    async (files: readonly ScanImportFileEntry[], units: ScanUnit, scaleFactor: number) => {
      for (const f of files) await importScanBytes(f.name, f.bytes, units, scaleFactor);
    },
    [importScanBytes],
  );
  const confirmUnitsAndScale = useScanConfirmUnitsAction(host, bridge, s, runner);
  const importSample = useCallback(
    async (units: ScanUnit) => {
      const mod = await s.ensureLoaded();
      await importScanBytes('sample-scan.ply', mod.buildSampleScanPly(), units);
    },
    [importScanBytes, s],
  );
  return { exit, enter, importScanBytes, importScanFiles, confirmUnitsAndScale, importSample };
}

export type ScanFeatureSessionDeps = {
  readonly host: FeatureHostContext;
  readonly state: ScanSessionUiState;
  readonly runner: ScanWorkerRunnerSlice;
  readonly bridge: ScanSessionBridge;
};

function useScanCoreSessionActions(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  runner: ScanWorkerRunnerSlice,
) {
  const lifecycle = useScanModeLifecycle(host, bridge, s, runner);
  const cleanupState = useScanCleanupState();
  const cleanup = useScanCleanupActions(host, bridge, s, cleanupState, runner.runWorkerJob);
  const { applyCrop, applyClean } = useScanCropCleanActions(host, bridge, s, runner.runWorkerJob);
  const applyDecimateOrRemesh = useScanDecimateAndRemesh(
    host,
    bridge,
    s,
    runner.runWorkerJob,
    cleanupState,
  );
  const { applyReconstruct, convertToMesh } = useScanReconAndConvert(
    host,
    bridge,
    s,
    runner.runWorkerJob,
  );
  const layerActions = useScanLayerActions(host, s);
  const { sliceResult, sendSliceToSketch } = useScanOverlayAndSlice(
    host,
    bridge,
    s,
    lifecycle.exit,
  );
  return {
    lifecycle,
    cleanupState,
    cleanup,
    convertToMesh,
    sliceResult,
    sendSliceToSketch,
    editActions: {
      applyCrop,
      applyClean,
      applyDecimateOrRemesh,
      applyReconstruct,
      layerActions,
    },
  };
}

function useScanOpenAndActions(
  core: ReturnType<typeof useScanCoreSessionActions>,
  s: ScanSessionUiState,
  am: ReturnType<typeof useScanAlignMeasureActions>,
) {
  const { lifecycle, cleanupState, cleanup, editActions } = core;
  const openTool = useCallback(
    (tool: ScanToolId) => {
      const scan = s.activeScan;
      if (tool === 'crop' && scan) s.setCropBox(scan.cropBoxMm ?? scan.boundsMm);
      if (tool === 'align') am.syncManualFromActive(scan);
      if ((tool === 'slice' || tool === 'sketch-fit') && scan) {
        const midZ = Number(((scan.boundsMm.minZ + scan.boundsMm.maxZ) * 0.5).toFixed(2));
        s.setSliceOpts((cur) => ({ ...cur, offsetMm: midZ }));
      }
      if (tool === 'repair' && scan && !cleanupState.repairReport) cleanup.onAnalyzeRepair();
      s.setActiveTool((cur) => (cur === tool ? null : tool));
    },
    [am, cleanup, cleanupState.repairReport, s],
  );
  const actions = useMemo(
    () => ({
      importScanBytes: lifecycle.importScanBytes,
      importScanFiles: lifecycle.importScanFiles,
      confirmUnitsAndScale: lifecycle.confirmUnitsAndScale,
      importSample: lifecycle.importSample,
      ...editActions.layerActions,
      applyCrop: editActions.applyCrop,
      applyClean: editActions.applyClean,
      applyDecimateOrRemesh: editActions.applyDecimateOrRemesh,
      applyReconstruct: editActions.applyReconstruct,
    }),
    [editActions, lifecycle],
  );
  return { openTool, actions };
}

/** Feature-owned Scan Mode (`Alt+5`) session hook using `FeatureHostContext`. */
export function useScanModeSession(deps: ScanFeatureSessionDeps) {
  const { host, state: s, runner, bridge } = deps;
  const core = useScanCoreSessionActions(host, bridge, s, runner);
  const { lifecycle, cleanupState, cleanup } = core;
  const am = useScanAlignMeasureActions(host, bridge, s, core.sliceResult);
  const surf = useScanSurfaceActions({
    host,
    bridge,
    s,
    runWorkerJob: runner.runWorkerJob,
    busy: runner.busy,
    selectionTriangles: cleanupState.selectedTriangles,
    onExitToParts: lifecycle.exit,
  });
  const phase3 = useScanPhase3FitActions(host, bridge, s, core.sliceResult, lifecycle.exit);
  const { openTool, actions } = useScanOpenAndActions(core, s, am);
  const { railActions, chromeProps } = useScanRailAndChrome({
    bridge,
    s,
    runner,
    openTool,
    convertToMesh: core.convertToMesh,
    sliceLoopCount: core.sliceResult?.loops2D.length ?? 0,
    sendSliceToSketch: core.sendSliceToSketch,
    actions,
    cleanup,
  });
  const onPickViewportPoint = useCallback(
    (pt: { x: number; y: number; z: number }) => {
      if (s.activeTool === 'register' && phase3.reg.handleRegPick(pt)) return;
      am.onViewportPickPoint(pt);
    },
    [am, phase3.reg, s.activeTool],
  );
  const onPickViewportRay = useScanViewportRayPicker(bridge, s, onPickViewportPoint);
  const enrichedChromeProps = useMemo(() => {
    const base = buildEnrichedScanChromeProps({
      base: chromeProps,
      host,
      s,
      am,
      phase3,
      sliceResult: core.sliceResult,
      busy: runner.busy,
      onPickViewportRay,
    });
    return base
      ? { ...base, sketch3dPanelProps: surf.sketch3dProps, surfacePanelProps: surf.surfaceProps }
      : null;
  }, [am, chromeProps, core.sliceResult, host, onPickViewportRay, phase3, runner.busy, s, surf]);
  return {
    active: s.active,
    activeTool: s.activeTool,
    activeScan: s.activeScan,
    railActions,
    enter: lifecycle.enter,
    exit: lifecycle.exit,
    openTool,
    chromeProps: enrichedChromeProps,
  };
}
