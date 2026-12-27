import { useCallback, useMemo } from 'react';
import type { FeatureHostContext } from '@3da/core';
import { buildEnrichedScanChromeProps } from './buildScanChromeProps';
import type { ScanToolId } from './scanModeTools';
import type {
  ScanSessionBridge,
  ScanSessionUiState,
  ScanWorkerRunnerSlice,
} from './scanSessionBridge';
import type { ScanSliceResult } from './scanTypes';
import type { useScanAlignMeasureActions } from './useScanAlignMeasureActions';
import type { useScanAnalysisActions } from './useScanAnalysisActions';
import type { useScanMeshOpsActions } from './useScanMeshOpsActions';
import type { useScanCleanupActions } from './useScanCleanupActions';
import type { useScanValidateExportActions } from './useScanValidateExportActions';
import { useScanRailAndChrome, useScanViewportRayPicker } from './useScanLayerActions';
import type { useScanPhase3FitActions } from './useScanPhase3FitActions';
import { useScanSolidsActions } from './useScanSolidsActions';
import type { useScanSurfaceActions } from './useScanSurfaceActions';

type ScanSolidsChromeArgs = {
  readonly host: FeatureHostContext;
  readonly bridge: ScanSessionBridge;
  readonly s: ScanSessionUiState;
  readonly runner: ScanWorkerRunnerSlice;
  readonly am: ReturnType<typeof useScanAlignMeasureActions>;
  readonly surf: ReturnType<typeof useScanSurfaceActions>;
  readonly analysis: ReturnType<typeof useScanAnalysisActions>;
  readonly validate: ReturnType<typeof useScanValidateExportActions>;
  readonly meshOps: ReturnType<typeof useScanMeshOpsActions>;
  readonly phase3: ReturnType<typeof useScanPhase3FitActions>;
  readonly openTool: (tool: ScanToolId) => void;
  readonly convertToMesh: () => Promise<void>;
  readonly sliceResult: ScanSliceResult | null;
  readonly sendSliceToSketch: () => void;
  readonly actions: Parameters<typeof useScanRailAndChrome>[0]['actions'];
  readonly cleanup: ReturnType<typeof useScanCleanupActions>;
  readonly onExitToParts: () => void;
};

function mergeAllScanChromeProps(
  base: ReturnType<typeof buildEnrichedScanChromeProps>,
  s: ScanSessionUiState,
  surf: ReturnType<typeof useScanSurfaceActions>,
  solids: ReturnType<typeof useScanSolidsActions>,
  analysis: ReturnType<typeof useScanAnalysisActions>,
  validate: ReturnType<typeof useScanValidateExportActions>,
  meshOps: ReturnType<typeof useScanMeshOpsActions>,
) {
  if (!base) return null;
  const probePicking =
    (s.activeTool === 'analyze' && analysis.overlayState.probeActive) ||
    (s.activeTool === 'solids' && solids.reliefBrushActive);
  return {
    ...base,
    overlayState: base.overlayState
      ? {
          ...base.overlayState,
          pickingActive: base.overlayState.pickingActive || probePicking,
        }
      : undefined,
    sketch3dPanelProps: surf.sketch3dProps,
    surfacePanelProps: surf.surfaceProps,
    solidsPanelProps: solids.solidsProps,
    hybridBooleanPanelProps: solids.hybridBooleanProps,
    analysisPanelProps: analysis.panelProps,
    analysisOverlayState: analysis.overlayState,
    onDragAnalysisCutOffset: analysis.setCutOffsetMm,
    validatePanelProps: validate.panelProps,
    validationOverlayState: validate.overlayState,
    onZoomToValidationIssue: validate.onZoomToIssue,
    meshOpsPanelProps: meshOps.panelProps,
    meshOpsOverlayState: meshOps.overlayState,
    onRemoveMeshOpsAnchor: meshOps.onRemoveAnchor,
  };
}

export function useScanSolidsAndChrome(args: ScanSolidsChromeArgs) {
  const { host, bridge, s, runner, am, surf, analysis, validate, meshOps, phase3, onExitToParts } =
    args;
  const solids = useScanSolidsActions({ host, bridge, s, onExitToParts });
  const hasSolidsContext =
    solids.solidsProps.closedSketches.length > 0 ||
    solids.solidsProps.mountRefs.length > 0 ||
    solids.solidsProps.solidTargets.length > 0 ||
    Boolean(s.activeScan);
  const { railActions, chromeProps } = useScanRailAndChrome({
    bridge,
    s,
    runner,
    openTool: args.openTool,
    convertToMesh: args.convertToMesh,
    sliceLoopCount: args.sliceResult?.loops2D.length ?? 0,
    sendSliceToSketch: args.sendSliceToSketch,
    actions: args.actions,
    cleanup: args.cleanup,
    hasSolidsContext,
    hasHybridOperands: solids.hybridBodyCount >= 2,
  });
  const onPickViewportPoint = useCallback(
    (pt: { x: number; y: number; z: number }) => {
      if (s.activeTool === 'solids' && solids.handleReliefBrushPick(pt)) return;
      if (s.activeTool === 'analyze' && analysis.handleProbePoint(pt)) return;
      if (s.activeTool === 'register' && phase3.reg.handleRegPick(pt)) return;
      am.onViewportPickPoint(pt);
    },
    [am, analysis, phase3.reg, s.activeTool, solids],
  );
  const onPickViewportRay = useScanViewportRayPicker(bridge, s, onPickViewportPoint);
  const enrichedChromeProps = useMemo(
    () =>
      mergeAllScanChromeProps(
        buildEnrichedScanChromeProps({
          base: chromeProps,
          host,
          s,
          am,
          phase3,
          sliceResult: args.sliceResult,
          busy: runner.busy,
          onPickViewportRay,
        }),
        s,
        surf,
        solids,
        analysis,
        validate,
        meshOps,
      ),
    [
      am,
      analysis,
      args.sliceResult,
      chromeProps,
      host,
      meshOps,
      onPickViewportRay,
      phase3,
      runner.busy,
      s,
      solids,
      surf,
      validate,
    ],
  );
  return { railActions, chromeProps: enrichedChromeProps };
}
