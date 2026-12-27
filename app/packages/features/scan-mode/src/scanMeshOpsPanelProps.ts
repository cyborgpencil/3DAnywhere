import type { NodeId } from '@3da/core';
import type {
  ScanDefeatureExpandRings,
  ScanMergeLayerSummary,
  ScanMergeMode,
  ScanMergePreset,
  ScanMeshOpsChromeProps,
  ScanMeshOpsTab,
  ScanBoundaryAnchorPin,
  ScanSegmentationResult,
} from './scanMeshOpsTypes';
import type { ScanSessionUiState } from './scanSessionBridge';

export type MeshOpsStateLike = {
  readonly tab: ScanMeshOpsTab;
  readonly setTab: (t: ScanMeshOpsTab) => void;
  readonly expandRings: ScanDefeatureExpandRings;
  readonly setExpandRings: (r: ScanDefeatureExpandRings) => void;
  readonly fairingPasses: number;
  readonly setFairingPasses: (v: number) => void;
  readonly smoothStrength: number;
  readonly setSmoothStrength: (v: number) => void;
  readonly anchors: readonly ScanBoundaryAnchorPin[];
  readonly setAnchors: (v: readonly ScanBoundaryAnchorPin[]) => void;
  readonly activeAnchorIndex: number | null;
  readonly setActiveAnchorIndex: (v: number | null) => void;
  readonly mergeMode: ScanMergeMode;
  readonly setMergeMode: (m: ScanMergeMode) => void;
  readonly mergePreset: ScanMergePreset;
  readonly setMergePreset: (p: ScanMergePreset) => void;
  readonly voxelMm: number;
  readonly setVoxelMm: (v: number) => void;
  readonly setUncheckedIds: (fn: (cur: readonly NodeId[]) => readonly NodeId[]) => void;
  readonly mergePreviewNote: string | null;
  readonly segmentAngleDeg: number;
  readonly setSegmentAngleDeg: (v: number) => void;
  readonly segResult: ScanSegmentationResult | null;
  readonly setSegResult: (r: ScanSegmentationResult | null) => void;
  readonly selectedRegionIds: readonly number[];
  readonly setSelectedRegionIds: (
    v: readonly number[] | ((cur: readonly number[]) => readonly number[]),
  ) => void;
  readonly statusNote: string | null;
};

type MeshOpsCallbacks = {
  readonly onApplyDefeature: () => Promise<void>;
  readonly onPinBoundaryCorner: () => void;
  readonly onSmoothBoundaries: () => Promise<void>;
  readonly runMerge: (commit: boolean) => Promise<void>;
  readonly onRunSegment: () => Promise<void>;
  readonly onMergeSelectedRegions: () => void;
  readonly onSplitSelectedRegion: () => void;
  readonly onUseRegionsAsSelection: () => void;
  readonly onRemoveAnchor: (vertexIndex: number) => void;
};

function buildMeshOpsHandlers(s: ScanSessionUiState, st: MeshOpsStateLike, cbs: MeshOpsCallbacks) {
  return {
    onChangeTab: st.setTab,
    onChangeExpandRings: st.setExpandRings,
    onChangeFairingPasses: (v: number) => {
      st.setFairingPasses(Math.max(1, Math.min(20, Math.round(v))));
    },
    onChangeSmoothStrength: (v: number) => {
      st.setSmoothStrength(Math.max(0.05, Math.min(0.9, v)));
    },
    onApplyDefeature: () => {
      void cbs.onApplyDefeature();
    },
    onPinBoundaryCorner: cbs.onPinBoundaryCorner,
    onClearAnchors: () => {
      st.setAnchors([]);
      st.setActiveAnchorIndex(null);
    },
    onRemoveAnchor: cbs.onRemoveAnchor,
    onSmoothBoundaries: () => {
      void cbs.onSmoothBoundaries();
    },
    onToggleMergeLayer: (id: NodeId) => {
      st.setUncheckedIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
    },
    onChangeMergeMode: st.setMergeMode,
    onChangeMergePreset: st.setMergePreset,
    onChangeVoxelMm: (v: number) => {
      st.setVoxelMm(Math.max(0.2, Math.min(20, v)));
    },
    onPreviewMerge: () => {
      void cbs.runMerge(false);
    },
    onCreateMerged: () => {
      void cbs.runMerge(true);
    },
    onChangeSegmentAngleDeg: (v: number) => {
      st.setSegmentAngleDeg(Math.max(2, Math.min(85, Math.round(v))));
    },
    onRunSegment: () => {
      void cbs.onRunSegment();
    },
    onToggleRegion: (regionId: number) => {
      st.setSelectedRegionIds((cur) =>
        cur.includes(regionId) ? cur.filter((x) => x !== regionId) : [...cur, regionId],
      );
    },
    onMergeSelectedRegions: cbs.onMergeSelectedRegions,
    onSplitSelectedRegion: cbs.onSplitSelectedRegion,
    onUseRegionsAsSelection: cbs.onUseRegionsAsSelection,
    onClearRegions: () => {
      st.setSegResult(null);
      st.setSelectedRegionIds([]);
    },
    onClose: () => {
      s.setActiveTool(null);
    },
  };
}

export function buildMeshOpsPanelProps(args: {
  readonly s: ScanSessionUiState;
  readonly st: MeshOpsStateLike;
  readonly busy: boolean;
  readonly selectedTriCount: number;
  readonly mergeSummaries: readonly ScanMergeLayerSummary[];
  readonly cbs: MeshOpsCallbacks;
}): ScanMeshOpsChromeProps {
  const { s, st } = args;
  return {
    tab: st.tab,
    hasMesh: Boolean(s.activeScan?.reconstructed),
    busy: args.busy,
    selectedTriCount: args.selectedTriCount,
    expandRings: st.expandRings,
    fairingPasses: st.fairingPasses,
    smoothStrength: st.smoothStrength,
    boundaryVertexCount: st.anchors.length,
    anchors: st.anchors,
    activeAnchorIndex: st.activeAnchorIndex,
    mergeLayers: args.mergeSummaries,
    mergeMode: st.mergeMode,
    mergePreset: st.mergePreset,
    voxelMm: st.voxelMm,
    mergePreviewNote: st.mergePreviewNote,
    segmentAngleDeg: st.segmentAngleDeg,
    regions: st.segResult?.regions ?? [],
    selectedRegionIds: st.selectedRegionIds,
    statusNote: st.statusNote,
    ...buildMeshOpsHandlers(s, st, args.cbs),
  };
}
