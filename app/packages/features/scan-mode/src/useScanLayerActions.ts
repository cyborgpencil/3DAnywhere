import { useCallback, useMemo } from 'react';
import {
  setScanReferenceVisibilityInPartCommand,
  updateScanNodeCommand,
  type FeatureHostContext,
  type NodeId,
  type ScanUnit,
} from '@3da/core';

const SCAN_UNIT_MM: Readonly<Record<ScanUnit, number>> = { mm: 1, cm: 10, m: 1000, in: 25.4 };
import type { LeftRailPartAction } from '@3da/ui';
import type { ScanCleanupChromeProps } from './scanCleanupTypes';
import type { ScanToolId } from './scanModeTools';
import {
  buildLazyScanChromeProps,
  type ScanSessionBridge,
  type ScanSessionUiState,
  type ScanWorkerRunnerSlice,
} from './scanSessionBridge';

export function useScanLayerActions(host: FeatureHostContext, s: ScanSessionUiState) {
  const toggleScanVisible = useCallback(
    (scanId: NodeId) => {
      const node = host.document.getDocument().nodes[scanId];
      if (node?.kind !== 'scan') return;
      host.document.store.dispatch(
        updateScanNodeCommand(
          scanId,
          { visible: !node.visible },
          node.visible ? 'Hide scan' : 'Show scan',
        ),
      );
    },
    [host.document],
  );
  const toggleScanLock = useCallback(
    (scanId: NodeId) => {
      const node = host.document.getDocument().nodes[scanId];
      if (node?.kind !== 'scan') return;
      host.document.store.dispatch(
        updateScanNodeCommand(
          scanId,
          { locked: !node.locked },
          node.locked ? 'Unlock scan' : 'Lock scan',
        ),
      );
    },
    [host.document],
  );
  const changeScanColor = useCallback(
    (scanId: NodeId, colorHex: string) => {
      host.document.store.dispatch(
        updateScanNodeCommand(scanId, { colorHex }, 'Change scan color'),
      );
    },
    [host.document],
  );
  const changeScanOpacity = useCallback(
    (scanId: NodeId, opacity: number) => {
      host.document.store.dispatch(
        updateScanNodeCommand(scanId, { opacity }, 'Change scan opacity'),
      );
    },
    [host.document],
  );
  const isolateScan = useCallback(
    (scanId: NodeId) => {
      const cmds = s.scans.map((scan) =>
        updateScanNodeCommand(scan.id, { visible: scan.id === scanId }, 'Isolate scan'),
      );
      if (cmds.length > 0) host.document.store.dispatchBatch('Isolate scan', cmds);
      s.setSelectedScanId(scanId);
    },
    [host.document, s],
  );
  const showAllScans = useCallback(() => {
    const cmds = s.scans.map((scan) =>
      updateScanNodeCommand(scan.id, { visible: true }, 'Show all scans'),
    );
    if (cmds.length > 0) host.document.store.dispatchBatch('Show all scans', cmds);
  }, [host.document, s.scans]);
  const toggleReferenceVisibleInPart = useCallback(
    (visible: boolean) => {
      host.document.store.dispatch(setScanReferenceVisibilityInPartCommand(visible));
    },
    [host.document],
  );
  return {
    toggleScanVisible,
    toggleScanLock,
    changeScanColor,
    changeScanOpacity,
    isolateScan,
    showAllScans,
    toggleReferenceVisibleInPart,
  };
}

function buildScanRailActionHandlers(
  activeTool: ScanToolId | null,
  hasScan: boolean,
  hasMesh: boolean,
  hasSolidsContext: boolean,
  hasHybridOperands: boolean,
  openTool: (tool: ScanToolId) => void,
  convertToMesh: () => Promise<void>,
) {
  return {
    activeTool,
    hasScan,
    hasMesh,
    hasSolidsContext,
    hasHybridOperands,
    onOpenImport: () => {
      openTool('import');
    },
    onOpenLayers: () => {
      openTool('layers');
    },
    onOpenSelect: () => {
      openTool('select');
    },
    onOpenAlign: () => {
      openTool('align');
    },
    onOpenMeasure: () => {
      openTool('measure');
    },
    onOpenRegister: () => {
      openTool('register');
    },
    onOpenPrimitives: () => {
      openTool('primitives');
    },
    onOpenSketchFit: () => {
      openTool('sketch-fit');
    },
    onOpenCrop: () => {
      openTool('crop');
    },
    onOpenClean: () => {
      openTool('clean');
    },
    onOpenRepair: () => {
      openTool('repair');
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
    onOpenSketch3d: () => {
      openTool('sketch-3d');
    },
    onOpenSurface: () => {
      openTool('surface');
    },
    onOpenSolids: () => {
      openTool('solids');
    },
    onOpenHybridBoolean: () => {
      openTool('hybrid-boolean');
    },
    onOpenAnalyze: () => {
      openTool('analyze');
    },
    onConvertToMesh: () => {
      void convertToMesh();
    },
  };
}

export function useScanRailAndChrome(deps: {
  readonly bridge: ScanSessionBridge;
  readonly s: ScanSessionUiState;
  readonly runner: ScanWorkerRunnerSlice;
  readonly openTool: (tool: ScanToolId) => void;
  readonly convertToMesh: () => Promise<void>;
  readonly sliceLoopCount: number;
  readonly sendSliceToSketch: () => void;
  readonly actions: Parameters<typeof buildLazyScanChromeProps>[2];
  readonly cleanup: ScanCleanupChromeProps;
  readonly hasSolidsContext?: boolean | undefined;
  readonly hasHybridOperands?: boolean | undefined;
}) {
  const {
    bridge,
    s,
    runner,
    openTool,
    convertToMesh,
    sliceLoopCount,
    sendSliceToSketch,
    actions,
    cleanup,
    hasSolidsContext = false,
    hasHybridOperands = false,
  } = deps;
  const railActions = useMemo<readonly LeftRailPartAction[]>(() => {
    if (!s.feature) return [];
    const rec = s.activeScan ? bridge.getScanRecord(s.activeScan) : undefined;
    const hasMesh = Boolean(s.activeScan?.reconstructed || rec?.cloud.mesh);
    return s.feature.buildScanModeRailActions(
      buildScanRailActionHandlers(
        s.activeTool,
        Boolean(s.activeScan),
        hasMesh,
        hasSolidsContext,
        hasHybridOperands,
        openTool,
        convertToMesh,
      ),
    );
  }, [
    bridge,
    convertToMesh,
    hasHybridOperands,
    hasSolidsContext,
    openTool,
    s.activeScan,
    s.activeTool,
    s.feature,
  ]);

  const chromeProps = useMemo(
    () =>
      s.active
        ? buildLazyScanChromeProps(s, runner, actions, sliceLoopCount, sendSliceToSketch, cleanup)
        : null,
    [actions, cleanup, runner, s, sendSliceToSketch, sliceLoopCount],
  );

  return { railActions, chromeProps };
}

/** Rescales a scan's working cloud when confirming units and scale factor (respects locked). */
export function useScanConfirmUnitsAction(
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

/** Raycasts against the active scan mesh and forwards the world hit point to the tool handler. */
export function useScanViewportRayPicker(
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  onPickPoint: (pt: { x: number; y: number; z: number }) => void,
) {
  return useCallback(
    (origin: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }) => {
      const scan = s.activeScan;
      const rec = scan ? bridge.getScanRecord(scan) : undefined;
      if (!scan || !rec || !s.feature?.pickScanSurfacePoint) return;
      const hit = s.feature.pickScanSurfacePoint(rec.cloud, scan.transform, origin, dir);
      if (hit) onPickPoint(hit.pointWorldMm);
    },
    [bridge, onPickPoint, s.activeScan, s.feature],
  );
}
