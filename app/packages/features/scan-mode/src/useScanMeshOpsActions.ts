import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FeatureHostContext, NodeId, ScanNode } from '@3da/core';
import type {
  ScanBoundaryAnchorPin,
  ScanDefeatureExpandRings,
  ScanMergeLayerInput,
  ScanMergeLayerSummary,
  ScanMergeMode,
  ScanMergePreset,
  ScanMeshOpsOverlayState,
  ScanMeshOpsTab,
  ScanSegmentationResult,
} from './scanMeshOpsTypes';
import { buildMeshOpsPanelProps } from './scanMeshOpsPanelProps';
import type {
  ScanSessionBridge,
  ScanSessionUiState,
  ScanWorkerRunnerSlice,
} from './scanSessionBridge';

function useMeshOpsState() {
  const [tab, setTab] = useState<ScanMeshOpsTab>('defeature');
  const [expandRings, setExpandRings] = useState<ScanDefeatureExpandRings>(1);
  const [fairingPasses, setFairingPasses] = useState(8);
  const [smoothStrength, setSmoothStrength] = useState(0.5);
  const [anchors, setAnchors] = useState<readonly ScanBoundaryAnchorPin[]>([]);
  const [activeAnchorIndex, setActiveAnchorIndex] = useState<number | null>(null);
  const [mergeMode, setMergeMode] = useState<ScanMergeMode>('remesh');
  const [mergePreset, setMergePreset] = useState<ScanMergePreset>('medium');
  const [voxelMm, setVoxelMm] = useState(1.2);
  const [uncheckedIds, setUncheckedIds] = useState<readonly NodeId[]>([]);
  const [mergePreviewNote, setMergePreviewNote] = useState<string | null>(null);
  const [segmentAngleDeg, setSegmentAngleDeg] = useState(25);
  const [segResult, setSegResult] = useState<ScanSegmentationResult | null>(null);
  const [selectedRegionIds, setSelectedRegionIds] = useState<readonly number[]>([]);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  return {
    tab,
    setTab,
    expandRings,
    setExpandRings,
    fairingPasses,
    setFairingPasses,
    smoothStrength,
    setSmoothStrength,
    anchors,
    setAnchors,
    activeAnchorIndex,
    setActiveAnchorIndex,
    mergeMode,
    setMergeMode,
    mergePreset,
    setMergePreset,
    voxelMm,
    setVoxelMm,
    uncheckedIds,
    setUncheckedIds,
    mergePreviewNote,
    setMergePreviewNote,
    segmentAngleDeg,
    setSegmentAngleDeg,
    segResult,
    setSegResult,
    selectedRegionIds,
    setSelectedRegionIds,
    statusNote,
    setStatusNote,
  };
}

function buildMergeInputs(
  s: ScanSessionUiState,
  bridge: ScanSessionBridge,
  uncheckedIds: readonly NodeId[],
): { readonly layers: ScanMergeLayerInput[]; readonly summaries: ScanMergeLayerSummary[] } {
  const skip = new Set(uncheckedIds);
  const layers: ScanMergeLayerInput[] = [];
  const summaries: ScanMergeLayerSummary[] = [];
  for (const scan of s.scans) {
    const rec = bridge.getScanRecord(scan);
    if (!rec?.cloud.mesh || rec.cloud.mesh.indices.length < 3) continue;
    const selected = scan.visible && !skip.has(scan.id);
    summaries.push({
      id: scan.id,
      name: scan.name,
      triCount: Math.floor(rec.cloud.mesh.indices.length / 3),
      selected,
    });
    if (!selected) continue;
    const mesh = rec.cloud.mesh;
    const worldPos =
      scan.transform && s.feature?.transformPositionsByScan
        ? s.feature.transformPositionsByScan(mesh.positions, scan.transform)
        : mesh.positions;
    const normals =
      scan.transform && s.feature?.computeMeshVertexNormals
        ? s.feature.computeMeshVertexNormals(worldPos, mesh.indices)
        : mesh.normals;
    layers.push({
      id: scan.id,
      name: scan.name,
      mesh: { positions: worldPos, indices: mesh.indices, normals },
      positions: worldPos,
      normals,
    });
  }
  return { layers, summaries };
}

function useDefeatureCallbacks(
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  runWorkerJob: ScanWorkerRunnerSlice['runWorkerJob'],
  selectedTriangles: readonly number[],
  st: ReturnType<typeof useMeshOpsState>,
) {
  const onApplyDefeature = useCallback(async () => {
    const scan = s.activeScan;
    const mod = s.feature;
    if (!scan || !mod) return;
    const rec = bridge.getScanRecord(scan);
    if (!rec?.cloud.mesh) return;
    if (selectedTriangles.length === 0) {
      st.setStatusNote('Select triangles to de-feature first.');
      return;
    }
    const res = await runWorkerJob(`defeature:${scan.id}:${String(Date.now())}`, {
      op: 'defeature',
      mesh: rec.cloud.mesh,
      selectedTriangles,
      expandRings: st.expandRings,
      fairingPasses: st.fairingPasses,
    });
    if (res?.op !== 'defeature') return;
    const msg = `De-featured ${String(res.removedTriangles)} tris, filled ${String(res.filledHoles)} hole(s)`;
    bridge.applyCloudUpdate(mod, scan, res.cloud, {}, 'De-feature scan', msg);
    st.setStatusNote(msg);
  }, [bridge, runWorkerJob, s.activeScan, s.feature, selectedTriangles, st]);

  const onPinBoundaryCorner = useCallback(() => {
    const scan = s.activeScan;
    if (!scan || !s.feature?.suggestBoundaryCornerAnchors) return;
    const rec = bridge.getScanRecord(scan);
    if (!rec?.cloud.mesh) return;
    const suggested = s.feature.suggestBoundaryCornerAnchors(rec.cloud, 4);
    const xf = s.feature.transformPointByScan;
    const worldPins = suggested.map((p) => ({
      ...p,
      positionMm: scan.transform && xf ? xf(p.positionMm, scan.transform) : p.positionMm,
    }));
    st.setAnchors(worldPins);
    st.setActiveAnchorIndex(worldPins[0]?.vertexIndex ?? null);
    st.setStatusNote(
      worldPins.length > 0
        ? `Pinned ${String(worldPins.length)} boundary corner anchor(s).`
        : 'No open boundaries found on this mesh.',
    );
  }, [bridge, s.activeScan, s.feature, st]);

  const onSmoothBoundaries = useCallback(async () => {
    const scan = s.activeScan;
    const mod = s.feature;
    if (!scan || !mod) return;
    const rec = bridge.getScanRecord(scan);
    if (!rec?.cloud.mesh) return;
    const res = await runWorkerJob(`smoothbnd:${scan.id}:${String(Date.now())}`, {
      op: 'smoothBoundary',
      mesh: rec.cloud.mesh,
      anchorVertexIndices: st.anchors.map((a) => a.vertexIndex),
      iterations: 6,
      strength: st.smoothStrength,
    });
    if (res?.op !== 'smoothBoundary') return;
    const msg = `Smoothed ${String(res.smoothedVertices)} boundary vert(s) across ${String(res.loopCount)} loop(s)`;
    bridge.applyCloudUpdate(mod, scan, res.cloud, {}, 'Smooth boundary', msg);
    st.setStatusNote(msg);
  }, [bridge, runWorkerJob, s.activeScan, s.feature, st]);

  return { onApplyDefeature, onPinBoundaryCorner, onSmoothBoundaries };
}

function useMergeCallback(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  runWorkerJob: ScanWorkerRunnerSlice['runWorkerJob'],
  st: ReturnType<typeof useMeshOpsState>,
  mergeLayers: readonly ScanMergeLayerInput[],
) {
  return useCallback(
    async (commit: boolean) => {
      if (mergeLayers.length === 0) {
        st.setStatusNote('Select at least one mesh scan layer to merge.');
        return;
      }
      const res = await runWorkerJob(`merge:${String(Date.now())}`, {
        op: 'mergeScans',
        layers: mergeLayers,
        mode: st.mergeMode,
        preset: st.mergePreset,
        voxelMm: st.mergeMode === 'remesh' ? st.voxelMm : undefined,
      });
      if (res?.op !== 'mergeScans') return;
      const modeLabel = res.mode === 'concat' ? 'Concat' : 'Remesh';
      const note = `${modeLabel} ready: ${String(res.triangleCount)} tris from ${String(res.inputLayerCount)} layer(s).`;
      st.setMergePreviewNote(note);
      if (!commit) return;
      if (!bridge.commitDerivedScan) {
        host.toast.show(note);
        return;
      }
      const mergedName = `Merged Scan (${modeLabel})`;
      const newId = bridge.commitDerivedScan(mergedName, res.cloud);
      s.setSelectedScanId(newId);
      const doneMsg = `Created ${mergedName} (${String(res.triangleCount)} tris); originals kept.`;
      st.setStatusNote(doneMsg);
      host.toast.show(doneMsg);
    },
    [bridge, host.toast, mergeLayers, runWorkerJob, s, st],
  );
}

function useSegmentCallbacks(
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  runWorkerJob: ScanWorkerRunnerSlice['runWorkerJob'],
  setSelectedTriangles: (tris: readonly number[]) => void,
  st: ReturnType<typeof useMeshOpsState>,
) {
  const onRunSegment = useCallback(async () => {
    const scan = s.activeScan;
    if (!scan) return;
    const rec = bridge.getScanRecord(scan);
    if (!rec?.cloud.mesh) return;
    const res = await runWorkerJob(`segment:${scan.id}:${String(Date.now())}`, {
      op: 'segmentMesh',
      mesh: rec.cloud.mesh,
      angleDeg: st.segmentAngleDeg,
    });
    if (res?.op !== 'segmentMesh') return;
    st.setSegResult(res.segmentation);
    st.setSelectedRegionIds(res.segmentation.regions[0] ? [res.segmentation.regions[0].id] : []);
    st.setStatusNote(`Found ${String(res.segmentation.regions.length)} region(s).`);
  }, [bridge, runWorkerJob, s.activeScan, st]);

  const onMergeSelectedRegions = useCallback(() => {
    const scan = s.activeScan;
    if (!scan || !st.segResult || !s.feature?.mergeSegmentRegions) return;
    const rec = bridge.getScanRecord(scan);
    if (!rec?.cloud.mesh) return;
    const next = s.feature.mergeSegmentRegions(rec.cloud.mesh, st.segResult, st.selectedRegionIds);
    st.setSegResult(next);
    st.setSelectedRegionIds(next.regions[0] ? [next.regions[0].id] : []);
    st.setStatusNote(`Merged into ${String(next.regions.length)} region(s).`);
  }, [bridge, s.activeScan, s.feature, st]);

  const onSplitSelectedRegion = useCallback(() => {
    const scan = s.activeScan;
    const regionId = st.selectedRegionIds[0];
    if (!scan || !st.segResult || regionId === undefined || !s.feature?.splitSegmentRegion) return;
    const rec = bridge.getScanRecord(scan);
    if (!rec?.cloud.mesh) return;
    const next = s.feature.splitSegmentRegion(rec.cloud.mesh, st.segResult, regionId);
    st.setSegResult(next);
    st.setStatusNote(`Split region; now ${String(next.regions.length)} region(s).`);
  }, [bridge, s.activeScan, s.feature, st]);

  const onUseRegionsAsSelection = useCallback(() => {
    if (!st.segResult || st.selectedRegionIds.length === 0) return;
    const picked = new Set(st.selectedRegionIds);
    const tris = st.segResult.regions
      .filter((r) => picked.has(r.id))
      .flatMap((r) => r.triangleIndices);
    setSelectedTriangles(tris);
    st.setStatusNote(`Selected ${String(tris.length)} triangle(s) from region(s).`);
  }, [setSelectedTriangles, st]);

  return {
    onRunSegment,
    onMergeSelectedRegions,
    onSplitSelectedRegion,
    onUseRegionsAsSelection,
  };
}

function useSegmentOverlaySync(
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  activeScan: ScanNode | null,
  segResult: ScanSegmentationResult | null,
  tab: ScanMeshOpsTab,
) {
  const publishedRef = useRef(false);
  useEffect(() => {
    if (s.activeTool !== 'mesh-ops' || tab !== 'segment' || !activeScan || !segResult) {
      if (publishedRef.current) {
        publishedRef.current = false;
        bridge.setPreviewOverlay(null);
      }
      return;
    }
    const rec = bridge.getScanRecord(activeScan);
    if (!rec?.cloud.mesh) return;
    publishedRef.current = true;
    const mesh = rec.cloud.mesh;
    const wp =
      activeScan.transform && s.feature?.transformPositionsByScan
        ? s.feature.transformPositionsByScan(mesh.positions, activeScan.transform)
        : mesh.positions;
    const wn = activeScan.transform ? undefined : mesh.normals;
    bridge.setPreviewOverlay({
      scanId: activeScan.id,
      heatmapMesh: {
        positions: wp,
        indices: mesh.indices,
        ...(wn ? { normals: wn } : {}),
        vertexColors: segResult.vertexColors,
      },
    });
  }, [activeScan, bridge, s.activeTool, s.feature, segResult, tab]);
}

/** Phase 6 Core Mesh Operations actions hook (F1.6, F1.7, F1.8). */
export function useScanMeshOpsActions(deps: {
  readonly host: FeatureHostContext;
  readonly bridge: ScanSessionBridge;
  readonly s: ScanSessionUiState;
  readonly runner: ScanWorkerRunnerSlice;
  readonly selectedTriangles: readonly number[];
  readonly setSelectedTriangles: (tris: readonly number[]) => void;
}) {
  const { host, bridge, s, runner, selectedTriangles, setSelectedTriangles } = deps;
  const st = useMeshOpsState();
  const activeScanId = s.activeScan?.id ?? null;

  useEffect(() => {
    st.setAnchors([]);
    st.setActiveAnchorIndex(null);
    st.setSegResult(null);
    st.setSelectedRegionIds([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeScanId]);

  const mergeInfo = useMemo(
    () => buildMergeInputs(s, bridge, st.uncheckedIds),
    [bridge, s, st.uncheckedIds],
  );
  const defeatureCbs = useDefeatureCallbacks(bridge, s, runner.runWorkerJob, selectedTriangles, st);
  const runMerge = useMergeCallback(host, bridge, s, runner.runWorkerJob, st, mergeInfo.layers);
  const segCbs = useSegmentCallbacks(bridge, s, runner.runWorkerJob, setSelectedTriangles, st);
  useSegmentOverlaySync(bridge, s, s.activeScan, st.segResult, st.tab);

  const onRemoveAnchor = useCallback(
    (vertexIndex: number) => {
      st.setAnchors((cur) => cur.filter((a) => a.vertexIndex !== vertexIndex));
      st.setActiveAnchorIndex((cur) => (cur === vertexIndex ? null : cur));
    },
    [st],
  );
  const overlayState = useMemo<ScanMeshOpsOverlayState>(
    () => ({
      anchors: s.activeTool === 'mesh-ops' && st.tab === 'defeature' ? st.anchors : [],
      activeAnchorIndex: st.activeAnchorIndex,
    }),
    [s.activeTool, st.activeAnchorIndex, st.anchors, st.tab],
  );
  const panelProps = useMemo(
    () =>
      buildMeshOpsPanelProps({
        s,
        st,
        busy: runner.busy,
        selectedTriCount: selectedTriangles.length,
        mergeSummaries: mergeInfo.summaries,
        cbs: { ...defeatureCbs, runMerge, ...segCbs, onRemoveAnchor },
      }),
    [
      defeatureCbs,
      mergeInfo.summaries,
      onRemoveAnchor,
      runMerge,
      runner.busy,
      s,
      segCbs,
      selectedTriangles.length,
      st,
    ],
  );
  return { panelProps, overlayState, onRemoveAnchor };
}
