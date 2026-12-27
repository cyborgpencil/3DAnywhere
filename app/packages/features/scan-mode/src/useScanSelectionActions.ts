import { useCallback } from 'react';
import { upsertScanSelectionCommand, type FeatureHostContext } from '@3da/core';
import type {
  ScanSessionBridge,
  ScanSessionUiState,
  ScanWorkerRunnerSlice,
} from './scanSessionBridge';
import type { ScanCleanupStateSlice } from './scanCleanupState';

function useSeedSelection(
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  c: ScanCleanupStateSlice,
) {
  const getMesh = useCallback(() => {
    if (!s.activeScan) return null;
    return bridge.getScanRecord(s.activeScan)?.cloud.mesh ?? null;
  }, [bridge, s.activeScan]);

  const onSeedSelectCenter = useCallback(() => {
    const mesh = getMesh();
    const mod = s.feature;
    if (!mesh || !mod) return;
    const total = Math.floor(mesh.indices.length / 3);
    if (total === 0) return;
    const hits = mod.selectTapToGrow(mesh.positions, mesh.indices, 0, c.selectAngleDeg);
    c.setSelectedTriangles((cur) => mod.applySelectionOp(cur, hits, c.selectOp, total));
  }, [c, getMesh, s.feature]);

  const onSeedSelectLargest = useCallback(() => {
    const mesh = getMesh();
    const mod = s.feature;
    if (!mesh || !mod) return;
    const largest = mod.findConnectedComponents(mesh.positions, mesh.indices)[0];
    if (!largest) return;
    const total = Math.floor(mesh.indices.length / 3);
    c.setSelectedTriangles((cur) =>
      mod.applySelectionOp(cur, largest.triangleIndices, c.selectOp, total),
    );
  }, [c, getMesh, s.feature]);

  const onSeedSelectSmallPieces = useCallback(() => {
    const mesh = getMesh();
    const mod = s.feature;
    if (!mesh || !mod) return;
    const det = mod.detectFloatingFragments(mesh.positions, mesh.indices, c.fragMaxTris);
    const total = Math.floor(mesh.indices.length / 3);
    c.setSelectedTriangles((cur) =>
      mod.applySelectionOp(cur, det.triangleIndices, c.selectOp, total),
    );
  }, [c, getMesh, s.feature]);

  return { getMesh, onSeedSelectCenter, onSeedSelectLargest, onSeedSelectSmallPieces };
}

function useSelectionMaskOps(
  getMesh: () => { readonly positions: Float32Array; readonly indices: Uint32Array } | null,
  s: ScanSessionUiState,
  c: ScanCleanupStateSlice,
) {
  const onGrowSelection = useCallback(() => {
    const mesh = getMesh();
    const mod = s.feature;
    if (!mesh || !mod || c.selectedTriangles.length === 0) return;
    const adj = mod.buildTriangleAdjacency(mesh.indices);
    c.setSelectedTriangles((cur) => mod.growSelection(cur, adj));
  }, [c, getMesh, s.feature]);

  const onShrinkSelection = useCallback(() => {
    const mesh = getMesh();
    const mod = s.feature;
    if (!mesh || !mod || c.selectedTriangles.length === 0) return;
    const adj = mod.buildTriangleAdjacency(mesh.indices);
    c.setSelectedTriangles((cur) => mod.shrinkSelection(cur, adj));
  }, [c, getMesh, s.feature]);

  const onInvertSelection = useCallback(() => {
    const mesh = getMesh();
    const mod = s.feature;
    if (!mesh || !mod) return;
    c.setSelectedTriangles((cur) => mod.invertSelection(cur, Math.floor(mesh.indices.length / 3)));
  }, [c, getMesh, s.feature]);

  const onHideSelection = useCallback(() => {
    if (c.selectedTriangles.length === 0) return;
    c.setHiddenTriangles((cur) => Array.from(new Set([...cur, ...c.selectedTriangles])));
    c.setSelectedTriangles([]);
  }, [c]);

  const onIsolateSelection = useCallback(() => {
    const mesh = getMesh();
    const mod = s.feature;
    if (!mesh || !mod || c.selectedTriangles.length === 0) return;
    c.setHiddenTriangles(
      mod.invertSelection(c.selectedTriangles, Math.floor(mesh.indices.length / 3)),
    );
  }, [c, getMesh, s.feature]);

  return {
    onGrowSelection,
    onShrinkSelection,
    onInvertSelection,
    onHideSelection,
    onIsolateSelection,
    onShowAllTriangles: () => {
      c.setHiddenTriangles([]);
    },
    onClearSelection: () => {
      c.setSelectedTriangles([]);
    },
  };
}

/** Hook for Scan Mode F1.2 region selection actions (seed, mask, visibility, save set, delete). */
export function useScanSelectionActions(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  c: ScanCleanupStateSlice,
  runWorkerJob: ScanWorkerRunnerSlice['runWorkerJob'],
) {
  const { getMesh, onSeedSelectCenter, onSeedSelectLargest, onSeedSelectSmallPieces } =
    useSeedSelection(bridge, s, c);
  const maskOps = useSelectionMaskOps(getMesh, s, c);

  const onSaveSelectionSet = useCallback(() => {
    if (!s.activeScan || c.selectedTriangles.length === 0) return;
    const num = (host.document.getDocument().scanRe?.selections?.length ?? 0) + 1;
    host.document.store.dispatch(
      upsertScanSelectionCommand({
        id: `scansel-${String(Date.now())}-${String(num)}`,
        scanId: s.activeScan.id,
        name: `Selection ${String(num)}`,
        meshRevision: 1,
        triangleIndices: [...c.selectedTriangles],
        colorHex: '#ff9f1c',
      }),
    );
    host.toast.show(`Saved Selection ${String(num)} (${String(c.selectedTriangles.length)} tris)`);
  }, [c.selectedTriangles, host.document, host.toast, s.activeScan]);

  const onDeleteSelectedTriangles = useCallback(async () => {
    if (!s.activeScan || c.selectedTriangles.length === 0) return;
    if (s.activeScan.locked) {
      host.toast.show('Unlock scan before editing.', 'warn');
      return;
    }
    const rec = bridge.getScanRecord(s.activeScan);
    if (!rec?.cloud.mesh) return;
    const mod = await s.ensureLoaded();
    const res = await runWorkerJob(`delsel:${s.activeScan.id}:${String(Date.now())}`, {
      op: 'deleteSelection',
      mesh: rec.cloud.mesh,
      selectedTriangles: c.selectedTriangles,
    });
    if (res?.op !== 'deleteSelection') return;
    bridge.applyCloudUpdate(
      mod,
      s.activeScan,
      res.cloud,
      {},
      'Delete selected scan triangles',
      `Deleted ${String(res.removedTriangles)} triangles`,
    );
    c.setSelectedTriangles([]);
    c.setHiddenTriangles([]);
    c.setRepairReport(null);
  }, [bridge, c, host.toast, runWorkerJob, s]);

  return {
    onSeedSelectCenter,
    onSeedSelectLargest,
    onSeedSelectSmallPieces,
    ...maskOps,
    onSaveSelectionSet,
    onDeleteSelectedTriangles: () => {
      void onDeleteSelectedTriangles();
    },
  };
}
