import { useCallback, useMemo, useState } from 'react';
import type { FeatureHostContext, NodeId, Vec3 } from '@3da/core';
import type { ClearanceOffsetResult } from './scanClearanceOffset';
import { CLEARANCE_PRESETS } from './scanClearancePresets';
import type { ScanSessionBridge, ScanSessionUiState } from './scanSessionBridge';
import type { Fitted2DSketchResult } from './scanSketchFit';
import type { ScanSliceFrame, ScanSliceResult } from './scanTypes';
import { useScanPrimitiveActions } from './useScanPrimitiveActions';
import { useScanRegisterActions } from './useScanRegisterActions';

function unprojectPoint(p: { readonly x: number; readonly y: number }, f: ScanSliceFrame): Vec3 {
  return {
    x: f.originMm.x + p.x * f.xAxis.x + p.y * f.yAxis.x,
    y: f.originMm.y + p.x * f.xAxis.y + p.y * f.yAxis.y,
    z: f.originMm.z + p.x * f.xAxis.z + p.y * f.yAxis.z,
  };
}

function useSketchFitDerived(
  s: ScanSessionUiState,
  sliceResult: ScanSliceResult | null,
  fitTolMm: number,
  offsetEnabled: boolean,
  offsetMm: number,
  wallThicknessMm: number,
) {
  const fitResult = useMemo<Fitted2DSketchResult | null>(() => {
    const fn = s.feature?.fitSectionContoursToPrimitives;
    if (s.activeTool !== 'sketch-fit' || !sliceResult || !fn) return null;
    return fn(sliceResult.loops2D, sliceResult.openChains2D ?? [], { toleranceMm: fitTolMm });
  }, [fitTolMm, s.activeTool, s.feature, sliceResult]);
  const offsetResult = useMemo<ClearanceOffsetResult | null>(() => {
    const fn = s.feature?.computeClearanceOffset;
    if (!offsetEnabled || !sliceResult || sliceResult.loops2D.length === 0 || !fn) return null;
    return fn(sliceResult.loops2D, { offsetMm, wallThicknessMm });
  }, [offsetEnabled, offsetMm, s.feature, sliceResult, wallThicknessMm]);
  const offsetPreview3D = useMemo<readonly (readonly Vec3[])[]>(() => {
    if (!offsetResult || !sliceResult?.frame) return [];
    const frame = sliceResult.frame;
    return offsetResult.combinedLoops2D.map((loop) => loop.map((p) => unprojectPoint(p, frame)));
  }, [offsetResult, sliceResult?.frame]);
  return { fitResult, offsetResult, offsetPreview3D };
}

function useSketchFitActions(
  host: FeatureHostContext,
  s: ScanSessionUiState,
  sliceResult: ScanSliceResult | null,
  exitToSketch: (sketchId: NodeId) => void,
) {
  const [fitTolMm, setFitTolMm] = useState(0.2);
  const [offsetEnabled, setOffsetEnabled] = useState(false);
  const [offsetMm, setOffsetMm] = useState(CLEARANCE_PRESETS.normal.offsetMm);
  const [wallThicknessMm, setWallThicknessMm] = useState(1.4);
  const { fitResult, offsetResult, offsetPreview3D } = useSketchFitDerived(
    s,
    sliceResult,
    fitTolMm,
    offsetEnabled,
    offsetMm,
    wallThicknessMm,
  );
  const sendFittedSketch = useCallback(() => {
    const buildFn = s.feature?.buildFittedSketchCommands;
    if (!fitResult || !sliceResult?.frame || !buildFn) return;
    const offLoops = offsetEnabled ? (offsetResult?.combinedLoops2D ?? []) : [];
    const built = buildFn(
      host.document.getDocument(),
      sliceResult.frame,
      fitResult,
      offLoops,
      host.document.nextId,
      offsetEnabled ? 'Offset Scan Sketch' : 'Fitted Scan Sketch',
      s.activeScan
        ? {
            scanId: s.activeScan.id,
            offsetMm: offsetEnabled ? offsetMm : 0,
            wallMm: offsetEnabled ? wallThicknessMm : 0,
          }
        : undefined,
    );
    host.document.store.dispatchBatch('Create fitted scan sketch', built.commands);
    exitToSketch(built.sketchId);
    host.toast.show(
      offsetEnabled
        ? `Created clearance offset sketch (${String(offLoops.length)} loop(s))`
        : `Created fitted sketch (${String(fitResult.segments.length)} curves)`,
    );
  }, [
    exitToSketch,
    fitResult,
    host.document,
    host.toast,
    offsetEnabled,
    offsetMm,
    offsetResult,
    s.activeScan,
    s.feature,
    sliceResult?.frame,
    wallThicknessMm,
  ]);
  return {
    fitTolMm,
    setFitTolMm,
    offsetEnabled,
    setOffsetEnabled,
    offsetMm,
    setOffsetMm,
    wallThicknessMm,
    setWallThicknessMm,
    fitResult,
    offsetResult,
    offsetPreview3D,
    sendFittedSketch,
  };
}

/** Composes Phase 3/6 Registration, Extended Primitives/Constraints, and Sketch Fit/Offset hooks. */
export function useScanPhase3FitActions(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  sliceResult: ScanSliceResult | null,
  exit: () => void,
) {
  const reg = useScanRegisterActions(host, bridge, s);
  const prim = useScanPrimitiveActions(host, bridge, s);
  const exitToSketch = useCallback(
    (sketchId: NodeId) => {
      exit();
      bridge.exitToSketch(sketchId);
    },
    [bridge, exit],
  );
  const fit = useSketchFitActions(host, s, sliceResult, exitToSketch);
  return { reg, prim, fit };
}
