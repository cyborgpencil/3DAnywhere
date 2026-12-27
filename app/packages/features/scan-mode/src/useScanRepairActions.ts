import { useCallback } from 'react';
import { upsertScanReFeatureCommand, type FeatureHostContext } from '@3da/core';
import type { ScanCleanupStateSlice } from './scanCleanupState';
import type {
  ScanSessionBridge,
  ScanSessionUiState,
  ScanWorkerRunnerSlice,
} from './scanSessionBridge';

function useScanFragmentActions(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  c: ScanCleanupStateSlice,
  runWorkerJob: ScanWorkerRunnerSlice['runWorkerJob'],
) {
  const onPreviewFragments = useCallback(() => {
    if (!s.activeScan || !s.feature) return;
    const rec = bridge.getScanRecord(s.activeScan);
    if (!rec?.cloud.mesh) return;
    const det = s.feature.detectFloatingFragments(
      rec.cloud.mesh.positions,
      rec.cloud.mesh.indices,
      c.fragMaxTris,
    );
    c.setFragPreviewCount(det.fragmentCount);
    c.setFragMarkers(
      det.markers.map((m) => ({
        id: m.id,
        positionMm: m.positionMm,
        label: m.label,
        kind: 'fragment',
      })),
    );
    c.setSelectedTriangles(det.triangleIndices);
    host.toast.show(`Found ${String(det.fragmentCount)} floating fragment(s)`);
  }, [bridge, c, host.toast, s.activeScan, s.feature]);

  const onRemoveFragments = useCallback(async () => {
    if (!s.activeScan) return;
    if (s.activeScan.locked) {
      host.toast.show('Unlock scan before editing.', 'warn');
      return;
    }
    const rec = bridge.getScanRecord(s.activeScan);
    if (!rec?.cloud.mesh) return;
    const mod = await s.ensureLoaded();
    const res = await runWorkerJob(`frags:${s.activeScan.id}:${String(Date.now())}`, {
      op: 'removeFragments',
      mesh: rec.cloud.mesh,
      maxTriCount: c.fragMaxTris,
    });
    if (res?.op !== 'removeFragments') return;
    bridge.applyCloudUpdate(
      mod,
      s.activeScan,
      res.cloud,
      {},
      'Remove floating scan fragments',
      `Removed ${String(res.removedFragments)} fragment(s)`,
    );
    c.setFragPreviewCount(0);
    c.setFragMarkers([]);
    c.setSelectedTriangles([]);
    c.setRepairReport(null);
  }, [bridge, c, host.toast, runWorkerJob, s]);

  return { onPreviewFragments, onRemoveFragments };
}

export function useScanClipFragmentActions(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  c: ScanCleanupStateSlice,
  runWorkerJob: ScanWorkerRunnerSlice['runWorkerJob'],
) {
  const { onPreviewFragments, onRemoveFragments } = useScanFragmentActions(
    host,
    bridge,
    s,
    c,
    runWorkerJob,
  );
  const onApplyClipPlane = useCallback(async () => {
    if (!s.activeScan) return;
    if (s.activeScan.locked) {
      host.toast.show('Unlock scan before editing.', 'warn');
      return;
    }
    const rec = bridge.getScanRecord(s.activeScan);
    if (!rec?.cloud.mesh) return;
    const mod = await s.ensureLoaded();
    const res = await runWorkerJob(`clip:${s.activeScan.id}:${String(Date.now())}`, {
      op: 'clipPlane',
      mesh: rec.cloud.mesh,
      axis: c.clipState.axis,
      offsetMm: c.clipState.offsetMm,
      keepSide: c.clipState.keepSide,
    });
    if (res?.op !== 'clipPlane') return;
    bridge.applyCloudUpdate(
      mod,
      s.activeScan,
      res.cloud,
      {},
      'Clip scan mesh by plane',
      `Clipped ${String(res.clippedTriangles)} triangles`,
    );
    c.setRepairReport(null);
  }, [bridge, c, host.toast, runWorkerJob, s]);

  return {
    onApplyClipPlane: () => {
      void onApplyClipPlane();
    },
    onPreviewFragments,
    onRemoveFragments: () => {
      void onRemoveFragments();
    },
  };
}

async function executeFillHolesJob(
  holeIndex: number | undefined,
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  c: ScanCleanupStateSlice,
  runWorkerJob: ScanWorkerRunnerSlice['runWorkerJob'],
): Promise<void> {
  if (!s.activeScan) return;
  if (s.activeScan.locked) {
    host.toast.show('Unlock scan before editing.', 'warn');
    return;
  }
  const rec = bridge.getScanRecord(s.activeScan);
  if (!rec?.cloud.mesh) return;
  const mod = await s.ensureLoaded();
  const res = await runWorkerJob(`fill:${s.activeScan.id}:${String(Date.now())}`, {
    op: 'fillHoles',
    mesh: rec.cloud.mesh,
    maxHoleEdges: holeIndex === undefined ? c.maxHoleEdges : undefined,
    holeIndex,
  });
  if (res?.op !== 'fillHoles') return;
  bridge.applyCloudUpdate(
    mod,
    s.activeScan,
    res.cloud,
    {},
    'Fill scan mesh holes',
    `Filled ${String(res.filledHoleCount)} hole(s) (+${String(res.addedTriangles)} tris)`,
  );
  host.document.store.dispatch(
    upsertScanReFeatureCommand({
      id: `scanre-fill-${s.activeScan.id}`,
      kind: 'scan-hole-fill',
      name: 'Scan hole fill',
      scanId: s.activeScan.id,
      suppressed: false,
      params: { maxHoleEdges: c.maxHoleEdges, filledHoleCount: res.filledHoleCount },
    }),
  );
  const nextDiag = await runWorkerJob(`analyze:${s.activeScan.id}:${String(Date.now())}`, {
    op: 'analyzeRepair',
    mesh: res.cloud.mesh ?? rec.cloud.mesh,
  });
  if (nextDiag?.op === 'analyzeRepair') c.setRepairReport(nextDiag.report);
}

async function executeFixNormalsJob(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  c: ScanCleanupStateSlice,
  runWorkerJob: ScanWorkerRunnerSlice['runWorkerJob'],
): Promise<void> {
  if (!s.activeScan) return;
  if (s.activeScan.locked) {
    host.toast.show('Unlock scan before editing.', 'warn');
    return;
  }
  const rec = bridge.getScanRecord(s.activeScan);
  if (!rec?.cloud.mesh) return;
  const mod = await s.ensureLoaded();
  const res = await runWorkerJob(`normals:${s.activeScan.id}:${String(Date.now())}`, {
    op: 'fixNormals',
    mesh: rec.cloud.mesh,
  });
  if (res?.op !== 'fixNormals') return;
  bridge.applyCloudUpdate(
    mod,
    s.activeScan,
    res.cloud,
    {},
    'Fix scan mesh normals',
    `Fixed ${String(res.flippedCount)} flipped triangle(s)`,
  );
  const nextDiag = await runWorkerJob(`analyze:${s.activeScan.id}:${String(Date.now())}`, {
    op: 'analyzeRepair',
    mesh: res.cloud.mesh ?? rec.cloud.mesh,
  });
  if (nextDiag?.op === 'analyzeRepair') c.setRepairReport(nextDiag.report);
}

function useRepairHoleAndNormalActions(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  c: ScanCleanupStateSlice,
  runWorkerJob: ScanWorkerRunnerSlice['runWorkerJob'],
) {
  const fillHoles = useCallback(
    (holeIndex?: number) => executeFillHolesJob(holeIndex, host, bridge, s, c, runWorkerJob),
    [bridge, c, host, runWorkerJob, s],
  );
  const onFixNormals = useCallback(
    () => executeFixNormalsJob(host, bridge, s, c, runWorkerJob),
    [bridge, c, host, runWorkerJob, s],
  );
  return { fillHoles, onFixNormals };
}

export function useScanRepairActions(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  c: ScanCleanupStateSlice,
  runWorkerJob: ScanWorkerRunnerSlice['runWorkerJob'],
) {
  const { fillHoles, onFixNormals } = useRepairHoleAndNormalActions(
    host,
    bridge,
    s,
    c,
    runWorkerJob,
  );

  const onAnalyzeRepair = useCallback(async () => {
    if (!s.activeScan) return;
    const rec = bridge.getScanRecord(s.activeScan);
    if (!rec?.cloud.mesh) return;
    const res = await runWorkerJob(`analyze:${s.activeScan.id}:${String(Date.now())}`, {
      op: 'analyzeRepair',
      mesh: rec.cloud.mesh,
    });
    if (res?.op === 'analyzeRepair') c.setRepairReport(res.report);
  }, [bridge, c, runWorkerJob, s.activeScan]);

  const onApplySmooth = useCallback(async () => {
    if (!s.activeScan) return;
    if (s.activeScan.locked) {
      host.toast.show('Unlock scan before editing.', 'warn');
      return;
    }
    const rec = bridge.getScanRecord(s.activeScan);
    if (!rec?.cloud.mesh) return;
    const mod = await s.ensureLoaded();
    const res = await runWorkerJob(`smooth:${s.activeScan.id}:${String(Date.now())}`, {
      op: 'smooth',
      mesh: rec.cloud.mesh,
      iterations: c.smoothIterations,
      selectedTriangles: c.selectedTriangles.length > 0 ? c.selectedTriangles : undefined,
    });
    if (res?.op !== 'smooth') return;
    bridge.applyCloudUpdate(
      mod,
      s.activeScan,
      res.cloud,
      {},
      'Smooth scan mesh',
      `Smoothed (${String(c.smoothIterations)} Taubin iters)`,
    );
  }, [bridge, c.selectedTriangles, c.smoothIterations, host.toast, runWorkerJob, s]);

  return {
    onAnalyzeRepair: () => {
      void onAnalyzeRepair();
    },
    onFillSmallHoles: () => {
      void fillHoles(undefined);
    },
    onFillSingleHole: (holeId: number) => {
      void fillHoles(holeId);
    },
    onFixNormals: () => {
      void onFixNormals();
    },
    onApplySmooth: () => {
      void onApplySmooth();
    },
  };
}
