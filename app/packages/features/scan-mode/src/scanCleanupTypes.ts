import type { BasePlaneName, Vec3 } from '@3da/core';
import type { ScanSelectionOp } from './scanRegionSelect';
import type { ScanWorkerDeviation, ScanWorkerRepairReport } from './scanTypes';

export type ScanDecimatePreset = 'low' | 'medium' | 'high';

export const DECIMATE_PRESET_RATIO: Readonly<Record<ScanDecimatePreset, number>> = {
  low: 0.25,
  medium: 0.5,
  high: 0.75,
};

export type ScanSelectToolMode = 'grow' | 'brush' | 'lasso' | 'component';

export type ScanCleanupOverlayMarker = {
  readonly id: number;
  readonly positionMm: Vec3;
  readonly label: string;
  readonly kind?: 'hole' | 'fragment' | undefined;
};

export type ScanPlaneClipState = {
  readonly axis: BasePlaneName;
  readonly offsetMm: number;
  readonly keepSide: 'positive' | 'negative';
};

export type ScanCleanupUiState = {
  readonly selectMode: ScanSelectToolMode;
  readonly selectOp: ScanSelectionOp;
  readonly selectVisibleOnly: boolean;
  readonly selectAngleDeg: number;
  readonly selectRadiusMm: number;
  readonly selectedTriangles: readonly number[];
  readonly hiddenTriangles: readonly number[];
  readonly clipState: ScanPlaneClipState;
  readonly fragMaxTris: number;
  readonly fragPreviewCount: number | null;
  readonly fragMarkers: readonly ScanCleanupOverlayMarker[];
  readonly repairReport: ScanWorkerRepairReport | null;
  readonly maxHoleEdges: number;
  readonly smoothIterations: number;
  readonly decimatePreset: ScanDecimatePreset;
  readonly decimateToleranceMm: number;
  readonly decimateDeviation: ScanWorkerDeviation | null;
  readonly decimatePreviewTris: number | null;
};

export type ScanCleanupChromeProps = {
  readonly selectMode: ScanSelectToolMode;
  readonly selectOp: ScanSelectionOp;
  readonly selectVisibleOnly: boolean;
  readonly selectAngleDeg: number;
  readonly selectRadiusMm: number;
  readonly selectedCount: number;
  readonly hiddenCount: number;
  readonly clipState: ScanPlaneClipState;
  readonly fragMaxTris: number;
  readonly fragPreviewCount: number | null;
  readonly repairReport: ScanWorkerRepairReport | null;
  readonly maxHoleEdges: number;
  readonly smoothIterations: number;
  readonly decimatePreset: ScanDecimatePreset;
  readonly decimateToleranceMm: number;
  readonly decimateDeviation: ScanWorkerDeviation | null;
  readonly decimatePreviewTris: number | null;
  readonly onChangeSelectMode: (mode: ScanSelectToolMode) => void;
  readonly onChangeSelectOp: (op: ScanSelectionOp) => void;
  readonly onChangeSelectVisibleOnly: (v: boolean) => void;
  readonly onChangeSelectAngleDeg: (v: number) => void;
  readonly onChangeSelectRadiusMm: (v: number) => void;
  readonly onSeedSelectCenter: () => void;
  readonly onSeedSelectLargest: () => void;
  readonly onSeedSelectSmallPieces: () => void;
  readonly onGrowSelection: () => void;
  readonly onShrinkSelection: () => void;
  readonly onInvertSelection: () => void;
  readonly onHideSelection: () => void;
  readonly onIsolateSelection: () => void;
  readonly onShowAllTriangles: () => void;
  readonly onClearSelection: () => void;
  readonly onSaveSelectionSet: () => void;
  readonly onDeleteSelectedTriangles: () => void;
  readonly onChangeClipState: (next: ScanPlaneClipState) => void;
  readonly onApplyClipPlane: () => void;
  readonly onChangeFragMaxTris: (v: number) => void;
  readonly onPreviewFragments: () => void;
  readonly onRemoveFragments: () => void;
  readonly onAnalyzeRepair: () => void;
  readonly onChangeMaxHoleEdges: (v: number) => void;
  readonly onFillSmallHoles: () => void;
  readonly onFillSingleHole: (holeId: number) => void;
  readonly onFixNormals: () => void;
  readonly onChangeSmoothIterations: (v: number) => void;
  readonly onApplySmooth: () => void;
  readonly onSelectDecimatePreset: (preset: ScanDecimatePreset) => void;
  readonly onChangeDecimateToleranceMm: (v: number) => void;
  readonly onPreviewDecimate: () => void;
};
