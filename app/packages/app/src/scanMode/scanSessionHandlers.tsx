import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  getScanNodes,
  type NodeId,
  type ProjectDocument,
  type ScanCropBoxMm,
  type ScanNode,
} from '@3da/core';
import type { LeftRailPartAction } from '@3da/ui';
import { resetRegisteredMode } from '../errors/crashLogService';
import { PanelErrorBoundary } from '../errors/PanelErrorBoundary';
import type { ShowToast } from '../files/projectFileActions';
import type { AppRuntime } from '../runtime';
import { activateSketchView } from '../sketchControllerHelpers';
import type {
  ScanReconstructOptions,
  ScanSliceOptions,
  ScanSliceResult,
  ScanToolId,
} from './scanModeFeature';
import { getLoadedScanModeFeature, type ScanModeFeatureModule } from './scanModeLoader';
import { getScanRecordForNode, setScanPreviewOverlay } from './scanRegistry';

export type ScanModeSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly showToast: ShowToast;
  readonly onExitToSketch: (sketchId: NodeId) => void;
};

export function useScanUiState(doc: ProjectDocument) {
  const [active, setActive] = useState(false);
  const [feature, setFeature] = useState<ScanModeFeatureModule | null>(() =>
    getLoadedScanModeFeature(),
  );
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

  const scanNodes = useMemo(() => getScanNodes(doc), [doc]);
  const activeScan: ScanNode | null = useMemo(() => {
    if (selectedScanId) {
      const hit = scanNodes.find((n) => n.id === selectedScanId);
      if (hit) return hit;
    }
    return scanNodes[scanNodes.length - 1] ?? null;
  }, [scanNodes, selectedScanId]);

  return {
    active,
    setActive,
    feature,
    setFeature,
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
    activeScan,
  };
}

export type ScanUiState = ReturnType<typeof useScanUiState>;

export function useScanOverlayAndSlice(
  deps: ScanModeSessionDeps,
  s: ScanUiState,
  exit: () => void,
): {
  readonly sliceResult: ScanSliceResult | null;
  readonly sendSliceToSketch: () => void;
} {
  const { runtime, showToast, onExitToSketch } = deps;
  const sliceResult: ScanSliceResult | null = useMemo(() => {
    if (!s.active || s.activeTool !== 'slice' || !s.activeScan || !s.feature) return null;
    const rec = getScanRecordForNode(s.activeScan);
    if (!rec) return null;
    return s.feature.computeSectionSlice(rec.cloud, s.sliceOpts);
  }, [s.active, s.activeScan, s.activeTool, s.feature, s.sliceOpts]);

  useEffect(() => {
    if (!s.active || !s.activeScan) return;
    if (s.activeTool === 'crop') {
      setScanPreviewOverlay({
        scanId: s.activeScan.id,
        cropBox: s.cropBox ?? s.activeScan.boundsMm,
      });
    } else if (s.activeTool === 'slice' && sliceResult) {
      setScanPreviewOverlay({
        scanId: s.activeScan.id,
        sectionSlice: {
          plane: sliceResult.plane,
          offsetMm: sliceResult.offsetMm,
          boundsMm: s.activeScan.boundsMm,
          loops: sliceResult.loops3D,
        },
      });
    } else {
      setScanPreviewOverlay(null);
    }
  }, [s.active, s.activeScan, s.activeTool, s.cropBox, sliceResult]);

  const sendSliceToSketch = useCallback(() => {
    if (!s.feature || !sliceResult || sliceResult.loops2D.length === 0) return;
    const { commands, sketchId } = s.feature.buildSliceSketchCommands(
      runtime.store.getDocument(),
      sliceResult,
      runtime.nextId,
    );
    runtime.store.dispatchBatch('Slice scan to sketch', commands);
    exit();
    activateSketchView(runtime, sketchId);
    onExitToSketch(sketchId);
    showToast(`Created sketch with ${String(sliceResult.loops2D.length)} closed loop(s)`);
  }, [exit, onExitToSketch, runtime, s.feature, showToast, sliceResult]);

  return { sliceResult, sendSliceToSketch };
}

/** Adapts screen props when Scan Mode (Alt+5) is active. */
export function withScanModeScreenProps<
  T extends {
    readonly uiMode: unknown;
    readonly contextName?: string | undefined;
    readonly modeActions?: readonly LeftRailPartAction[] | undefined;
    readonly activeToolLabel?: string | null | undefined;
    readonly toolPanelOpen?: boolean | undefined;
    readonly viewChrome: ReactNode;
  },
>(
  screenProps: T,
  scanMode: {
    readonly active: boolean;
    readonly activeTool: ScanToolId | null;
    readonly activeScan: ScanNode | null;
    readonly railActions: readonly LeftRailPartAction[];
    readonly renderChrome: () => ReactNode;
  },
): T {
  if (!scanMode.active) return screenProps;
  const chrome = scanMode.renderChrome();
  const toolLabel = scanMode.activeTool
    ? scanMode.activeTool.charAt(0).toUpperCase() + scanMode.activeTool.slice(1)
    : null;
  return {
    ...screenProps,
    uiMode: 'scan',
    contextName: scanMode.activeScan?.name ?? 'Scan 1',
    modeActions: scanMode.railActions,
    activeToolLabel: toolLabel ?? screenProps.activeToolLabel,
    toolPanelOpen: Boolean(screenProps.toolPanelOpen) || scanMode.activeTool !== null,
    viewChrome: chrome ? (
      <>
        {screenProps.viewChrome}
        <PanelErrorBoundary
          boundaryId="scan-workspace"
          panelLabel="Scan workspace"
          placement="workspace"
          modeLabel="scan"
          onResetPanel={() => {
            resetRegisteredMode('scan');
          }}
        >
          {chrome}
        </PanelErrorBoundary>
      </>
    ) : (
      screenProps.viewChrome
    ),
  };
}
