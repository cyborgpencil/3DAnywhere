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
import type { useScanCleanupActions } from './useScanCleanupActions';
import { useScanRailAndChrome, useScanViewportRayPicker } from './useScanLayerActions';
import type { useScanPhase3FitActions } from './useScanPhase3FitActions';
import { useScanSolidsActions } from './useScanSolidsActions';
import type { useScanSurfaceActions } from './useScanSurfaceActions';

export function useScanSolidsAndChrome(args: {
  readonly host: FeatureHostContext;
  readonly bridge: ScanSessionBridge;
  readonly s: ScanSessionUiState;
  readonly runner: ScanWorkerRunnerSlice;
  readonly am: ReturnType<typeof useScanAlignMeasureActions>;
  readonly surf: ReturnType<typeof useScanSurfaceActions>;
  readonly phase3: ReturnType<typeof useScanPhase3FitActions>;
  readonly openTool: (tool: ScanToolId) => void;
  readonly convertToMesh: () => Promise<void>;
  readonly sliceResult: ScanSliceResult | null;
  readonly sendSliceToSketch: () => void;
  readonly actions: Parameters<typeof useScanRailAndChrome>[0]['actions'];
  readonly cleanup: ReturnType<typeof useScanCleanupActions>;
  readonly onExitToParts: () => void;
}) {
  const { host, bridge, s, runner, am, surf, phase3, onExitToParts } = args;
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
      if (s.activeTool === 'register' && phase3.reg.handleRegPick(pt)) return;
      am.onViewportPickPoint(pt);
    },
    [am, phase3.reg, s.activeTool],
  );
  const onPickViewportRay = useScanViewportRayPicker(bridge, s, onPickViewportPoint);
  const enrichedChromeProps = useMemo(() => {
    const base = buildEnrichedScanChromeProps({
      base: chromeProps,
      host,
      s,
      am,
      phase3,
      sliceResult: args.sliceResult,
      busy: runner.busy,
      onPickViewportRay,
    });
    return base
      ? {
          ...base,
          sketch3dPanelProps: surf.sketch3dProps,
          surfacePanelProps: surf.surfaceProps,
          solidsPanelProps: solids.solidsProps,
          hybridBooleanPanelProps: solids.hybridBooleanProps,
        }
      : null;
  }, [
    am,
    args.sliceResult,
    chromeProps,
    host,
    onPickViewportRay,
    phase3,
    runner.busy,
    s,
    solids,
    surf,
  ]);
  return { railActions, chromeProps: enrichedChromeProps };
}
