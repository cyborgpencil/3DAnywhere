import { useCallback, useEffect } from 'react';
import type { FeatureHostContext } from '@3da/core';
import { DECIMATE_PRESET_RATIO, type ScanDecimatePreset } from './scanCleanupTypes';
import type { ScanCleanupStateSlice } from './scanCleanupState';
import { useScanClipFragmentActions, useScanRepairActions } from './useScanRepairActions';
import { useScanSelectionActions } from './useScanSelectionActions';
import type {
  ScanSessionBridge,
  ScanSessionUiState,
  ScanWorkerRunnerSlice,
} from './scanSessionBridge';

export { useScanCleanupState, type ScanCleanupStateSlice } from './scanCleanupState';

function useCleanupOverlaySync(
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  c: ScanCleanupStateSlice,
): void {
  const activeScanId = s.activeScan?.id ?? null;
  const {
    setSelectedTriangles,
    setHiddenTriangles,
    setFragPreviewCount,
    setFragMarkers,
    setRepairReport,
    setDecimateDeviation,
    setDecimatePreviewTris,
  } = c;
  useEffect(() => {
    setSelectedTriangles([]);
    setHiddenTriangles([]);
    setFragPreviewCount(null);
    setFragMarkers([]);
    setRepairReport(null);
    setDecimateDeviation(null);
    setDecimatePreviewTris(null);
  }, [
    activeScanId,
    setDecimateDeviation,
    setDecimatePreviewTris,
    setFragMarkers,
    setFragPreviewCount,
    setHiddenTriangles,
    setRepairReport,
    setSelectedTriangles,
  ]);

  useEffect(() => {
    if (!s.active || !s.activeScan) return;
    if (s.activeTool === 'select') {
      bridge.setPreviewOverlay({
        scanId: s.activeScan.id,
        selectedTriangleIndices: c.selectedTriangles,
        hiddenTriangleIndices: c.hiddenTriangles,
      });
    } else if (s.activeTool === 'clean') {
      if (c.fragMarkers.length > 0) {
        bridge.setPreviewOverlay({
          scanId: s.activeScan.id,
          selectedTriangleIndices: c.selectedTriangles,
          markers: c.fragMarkers,
        });
      } else {
        bridge.setPreviewOverlay(null);
      }
    } else if (s.activeTool === 'repair') {
      if (c.repairReport) {
        bridge.setPreviewOverlay({
          scanId: s.activeScan.id,
          markers: c.repairReport.holes.map((h) => ({
            id: h.id,
            positionMm: h.centroidMm,
            label: `H${String(h.id + 1)}`,
            kind: 'hole',
          })),
        });
      } else {
        bridge.setPreviewOverlay(null);
      }
    }
  }, [
    bridge,
    c.fragMarkers,
    c.hiddenTriangles,
    c.repairReport,
    c.selectedTriangles,
    s.active,
    s.activeScan,
    s.activeTool,
  ]);
}

function useDecimatePreviewActions(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  c: ScanCleanupStateSlice,
  runWorkerJob: ScanWorkerRunnerSlice['runWorkerJob'],
) {
  const onSelectDecimatePreset = useCallback(
    (preset: ScanDecimatePreset) => {
      c.setDecimatePreset(preset);
      const scan = s.activeScan;
      if (!scan) return;
      const base = scan.reconstructed ? scan.triangleCount : scan.pointCount;
      s.setDecimateTarget(Math.max(8, Math.round(base * DECIMATE_PRESET_RATIO[preset])));
    },
    [c, s],
  );

  const onPreviewDecimate = useCallback(async () => {
    if (!s.activeScan) return;
    const rec = bridge.getScanRecord(s.activeScan);
    if (!rec) return;
    const res = await runWorkerJob(`decprev:${s.activeScan.id}:${String(Date.now())}`, {
      op: 'decimate',
      positions: rec.cloud.positions,
      normals: rec.cloud.normals,
      colors: rec.cloud.colors,
      mesh: rec.cloud.mesh,
      targetCount: s.decimateTarget,
      toleranceMm: c.decimateToleranceMm,
      previewOnly: true,
    });
    if (res?.op !== 'decimate') return;
    const tris = res.cloud.mesh ? Math.floor(res.cloud.mesh.indices.length / 3) : 0;
    c.setDecimatePreviewTris(tris);
    c.setDecimateDeviation(res.deviation ?? null);
    host.toast.show(
      res.deviation
        ? `Preview: ${String(tris)} tris · max ${res.deviation.maxErrorMm.toFixed(2)} mm`
        : `Preview: ${String(res.cloud.pointCount)} pts`,
    );
  }, [bridge, c, host.toast, runWorkerJob, s]);

  return {
    onSelectDecimatePreset,
    onPreviewDecimate: () => {
      void onPreviewDecimate();
    },
  };
}

/** Composes all Phase 2 cleanup, selection, repair, and decimation-preview session actions. */
export function useScanCleanupActions(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  c: ScanCleanupStateSlice,
  runWorkerJob: ScanWorkerRunnerSlice['runWorkerJob'],
) {
  const selection = useScanSelectionActions(host, bridge, s, c, runWorkerJob);
  const clipFrags = useScanClipFragmentActions(host, bridge, s, c, runWorkerJob);
  const repair = useScanRepairActions(host, bridge, s, c, runWorkerJob);
  const decimatePrev = useDecimatePreviewActions(host, bridge, s, c, runWorkerJob);
  useCleanupOverlaySync(bridge, s, c);

  return {
    selectMode: c.selectMode,
    selectOp: c.selectOp,
    selectVisibleOnly: c.selectVisibleOnly,
    selectAngleDeg: c.selectAngleDeg,
    selectRadiusMm: c.selectRadiusMm,
    selectedCount: c.selectedTriangles.length,
    hiddenCount: c.hiddenTriangles.length,
    clipState: c.clipState,
    fragMaxTris: c.fragMaxTris,
    fragPreviewCount: c.fragPreviewCount,
    repairReport: c.repairReport,
    maxHoleEdges: c.maxHoleEdges,
    smoothIterations: c.smoothIterations,
    decimatePreset: c.decimatePreset,
    decimateToleranceMm: c.decimateToleranceMm,
    decimateDeviation: c.decimateDeviation,
    decimatePreviewTris: c.decimatePreviewTris,
    onChangeSelectMode: c.setSelectMode,
    onChangeSelectOp: c.setSelectOp,
    onChangeSelectVisibleOnly: c.setSelectVisibleOnly,
    onChangeSelectAngleDeg: c.setSelectAngleDeg,
    onChangeSelectRadiusMm: c.setSelectRadiusMm,
    ...selection,
    onChangeClipState: c.setClipState,
    onChangeFragMaxTris: c.setFragMaxTris,
    ...clipFrags,
    ...repair,
    onChangeMaxHoleEdges: c.setMaxHoleEdges,
    onChangeSmoothIterations: c.setSmoothIterations,
    onChangeDecimateToleranceMm: c.setDecimateToleranceMm,
    ...decimatePrev,
  };
}
