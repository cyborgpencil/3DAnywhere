import type { NodeId, Vec3Mm } from '@3da/core';
import type { ScanMeshData, ScanPointCloudData } from './scanTypes';

export type ScanMeshOpsTab = 'defeature' | 'merge' | 'segment';

export type ScanDefeatureExpandRings = 0 | 1 | 2;

export type ScanBoundaryAnchorPin = {
  readonly vertexIndex: number;
  readonly label: string;
  readonly positionMm: Vec3Mm;
};

export type ScanDefeatureResult = {
  readonly cloud: ScanPointCloudData;
  readonly removedTriangles: number;
  readonly expandedTriangles: number;
  readonly filledHoles: number;
  readonly addedTriangles: number;
};

export type ScanBoundarySmoothResult = {
  readonly cloud: ScanPointCloudData;
  readonly smoothedVertices: number;
  readonly loopCount: number;
};

export type ScanMergeMode = 'concat' | 'remesh';

export type ScanMergePreset = 'coarse' | 'medium' | 'fine';

export type ScanMergeLayerInput = {
  readonly id: NodeId;
  readonly name: string;
  readonly mesh: ScanMeshData;
  readonly positions?: Float32Array | undefined;
  readonly normals?: Float32Array | undefined;
};

export type ScanMergeLayerSummary = {
  readonly id: NodeId;
  readonly name: string;
  readonly triCount: number;
  readonly selected: boolean;
};

export type ScanMergeResult = {
  readonly cloud: ScanPointCloudData;
  readonly mode: ScanMergeMode;
  readonly inputLayerCount: number;
  readonly triangleCount: number;
  readonly voxelMm?: number | undefined;
};

export type ScanSegmentKind = 'flat' | 'cylindrical' | 'freeform';

export type ScanSegmentRegion = {
  readonly id: number;
  readonly label: string;
  readonly kind: ScanSegmentKind;
  readonly triangleIndices: readonly number[];
  readonly colorHex: string;
  readonly rgb: readonly [number, number, number];
};

export type ScanSegmentationResult = {
  readonly regions: readonly ScanSegmentRegion[];
  readonly triangleRegionIds: Uint32Array;
  readonly vertexColors: Float32Array;
  readonly angleDeg: number;
};

export type ScanMeshOpsOverlayState = {
  readonly anchors: readonly ScanBoundaryAnchorPin[];
  readonly activeAnchorIndex: number | null;
};

export type ScanMeshOpsChromeProps = {
  readonly tab: ScanMeshOpsTab;
  readonly hasMesh: boolean;
  readonly busy: boolean;
  readonly selectedTriCount: number;
  readonly expandRings: ScanDefeatureExpandRings;
  readonly fairingPasses: number;
  readonly smoothStrength: number;
  readonly boundaryVertexCount: number;
  readonly anchors: readonly ScanBoundaryAnchorPin[];
  readonly activeAnchorIndex: number | null;
  readonly mergeLayers: readonly ScanMergeLayerSummary[];
  readonly mergeMode: ScanMergeMode;
  readonly mergePreset: ScanMergePreset;
  readonly voxelMm: number;
  readonly mergePreviewNote: string | null;
  readonly segmentAngleDeg: number;
  readonly regions: readonly ScanSegmentRegion[];
  readonly selectedRegionIds: readonly number[];
  readonly statusNote: string | null;
  readonly onChangeTab: (tab: ScanMeshOpsTab) => void;
  readonly onChangeExpandRings: (rings: ScanDefeatureExpandRings) => void;
  readonly onChangeFairingPasses: (passes: number) => void;
  readonly onChangeSmoothStrength: (strength: number) => void;
  readonly onApplyDefeature: () => void;
  readonly onPinBoundaryCorner: () => void;
  readonly onClearAnchors: () => void;
  readonly onRemoveAnchor: (vertexIndex: number) => void;
  readonly onSmoothBoundaries: () => void;
  readonly onToggleMergeLayer: (id: NodeId) => void;
  readonly onChangeMergeMode: (mode: ScanMergeMode) => void;
  readonly onChangeMergePreset: (preset: ScanMergePreset) => void;
  readonly onChangeVoxelMm: (voxelMm: number) => void;
  readonly onPreviewMerge: () => void;
  readonly onCreateMerged: () => void;
  readonly onChangeSegmentAngleDeg: (deg: number) => void;
  readonly onRunSegment: () => void;
  readonly onToggleRegion: (regionId: number) => void;
  readonly onMergeSelectedRegions: () => void;
  readonly onSplitSelectedRegion: () => void;
  readonly onUseRegionsAsSelection: () => void;
  readonly onClearRegions: () => void;
  readonly onClose: () => void;
};
