import { useState } from 'react';
import type {
  ScanCleanupOverlayMarker,
  ScanDecimatePreset,
  ScanPlaneClipState,
  ScanSelectToolMode,
} from './scanCleanupTypes';
import type { ScanSelectionOp } from './scanRegionSelect';
import type { ScanWorkerDeviation, ScanWorkerRepairReport } from './scanTypes';

export function useScanCleanupState() {
  const [selectMode, setSelectMode] = useState<ScanSelectToolMode>('grow');
  const [selectOp, setSelectOp] = useState<ScanSelectionOp>('add');
  const [selectVisibleOnly, setSelectVisibleOnly] = useState(true);
  const [selectAngleDeg, setSelectAngleDeg] = useState(30);
  const [selectRadiusMm, setSelectRadiusMm] = useState(8);
  const [selectedTriangles, setSelectedTriangles] = useState<readonly number[]>([]);
  const [hiddenTriangles, setHiddenTriangles] = useState<readonly number[]>([]);
  const [clipState, setClipState] = useState<ScanPlaneClipState>({
    axis: 'XY',
    offsetMm: 0,
    keepSide: 'positive',
  });
  const [fragMaxTris, setFragMaxTris] = useState(24);
  const [fragPreviewCount, setFragPreviewCount] = useState<number | null>(null);
  const [fragMarkers, setFragMarkers] = useState<readonly ScanCleanupOverlayMarker[]>([]);
  const [repairReport, setRepairReport] = useState<ScanWorkerRepairReport | null>(null);
  const [maxHoleEdges, setMaxHoleEdges] = useState(8);
  const [smoothIterations, setSmoothIterations] = useState(3);
  const [decimatePreset, setDecimatePreset] = useState<ScanDecimatePreset>('medium');
  const [decimateToleranceMm, setDecimateToleranceMm] = useState(0.1);
  const [decimateDeviation, setDecimateDeviation] = useState<ScanWorkerDeviation | null>(null);
  const [decimatePreviewTris, setDecimatePreviewTris] = useState<number | null>(null);

  return {
    selectMode,
    setSelectMode,
    selectOp,
    setSelectOp,
    selectVisibleOnly,
    setSelectVisibleOnly,
    selectAngleDeg,
    setSelectAngleDeg,
    selectRadiusMm,
    setSelectRadiusMm,
    selectedTriangles,
    setSelectedTriangles,
    hiddenTriangles,
    setHiddenTriangles,
    clipState,
    setClipState,
    fragMaxTris,
    setFragMaxTris,
    fragPreviewCount,
    setFragPreviewCount,
    fragMarkers,
    setFragMarkers,
    repairReport,
    setRepairReport,
    maxHoleEdges,
    setMaxHoleEdges,
    smoothIterations,
    setSmoothIterations,
    decimatePreset,
    setDecimatePreset,
    decimateToleranceMm,
    setDecimateToleranceMm,
    decimateDeviation,
    setDecimateDeviation,
    decimatePreviewTris,
    setDecimatePreviewTris,
  };
}

export type ScanCleanupStateSlice = ReturnType<typeof useScanCleanupState>;
