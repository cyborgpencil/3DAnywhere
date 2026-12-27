import { useCallback, useMemo, useState } from 'react';
import type { FeatureHostContext, NodeId, Vec3 } from '@3da/core';
import type { ClearanceOffsetResult } from './scanClearanceOffset';
import { CLEARANCE_PRESETS } from './scanClearancePresets';
import type { FittedPrimitive } from './scanPrimitives';
import type { ScanSessionBridge, ScanSessionUiState } from './scanSessionBridge';
import type { Fitted2DSketchResult } from './scanSketchFit';
import type { ScanSliceFrame, ScanSliceResult } from './scanTypes';
import type { ScanPrimitiveKind } from './ui/ScanPrimitivesPanel';
import { useScanRegisterActions } from './useScanRegisterActions';

function unprojectPoint(p: { readonly x: number; readonly y: number }, f: ScanSliceFrame): Vec3 {
  return {
    x: f.originMm.x + p.x * f.xAxis.x + p.y * f.yAxis.x,
    y: f.originMm.y + p.x * f.xAxis.y + p.y * f.yAxis.y,
    z: f.originMm.z + p.x * f.xAxis.z + p.y * f.yAxis.z,
  };
}

function usePrimitiveActions(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
) {
  const [primKind, setPrimKind] = useState<ScanPrimitiveKind>('cylinder');
  const [primTolMm, setPrimTolMm] = useState(0.5);
  const [primRegionSetId, setPrimRegionSetId] = useState<string | null>(null);
  const [primResult, setPrimResult] = useState<FittedPrimitive | null>(null);
  const [primError, setPrimError] = useState<string | null>(null);
  const runFitPrimitive = useCallback(() => {
    const scan = s.activeScan;
    const rec = scan ? bridge.getScanRecord(scan) : undefined;
    const api = s.feature;
    if (!scan || !rec || !api) return;
    const selSet = primRegionSetId
      ? host.document.getDocument().scanRe?.selections?.find((x) => x.id === primRegionSetId)
      : undefined;
    const triangleFilter = selSet ? new Set(selSet.triangleIndices) : undefined;
    const opts = { toleranceMm: primTolMm, triangleFilter };
    try {
      const fit =
        primKind === 'plane'
          ? api.fitPrimitivePlane?.(rec.cloud, scan.transform, opts)
          : primKind === 'cylinder'
            ? api.fitPrimitiveCylinder?.(rec.cloud, scan.transform, opts)
            : api.fitPrimitiveCircle?.(rec.cloud, scan.transform, opts);
      setPrimResult(fit ?? null);
      setPrimError(null);
    } catch (err: unknown) {
      setPrimResult(null);
      setPrimError(err instanceof Error ? err.message : 'Primitive fit failed.');
    }
  }, [bridge, host.document, primKind, primRegionSetId, primTolMm, s.activeScan, s.feature]);
  const createPrimitiveReference = useCallback(() => {
    const scan = s.activeScan;
    const api = s.feature;
    if (!scan || !primResult || !api) return;
    const doc = host.document.getDocument();
    if (primResult.kind === 'plane' && api.buildPrimitivePlaneCommands) {
      const built = api.buildPrimitivePlaneCommands(doc, scan.id, primResult, host.document.nextId);
      host.document.store.dispatchBatch('Create fitted plane', built.commands);
      host.toast.show('Created Parts Plane from scan fit');
    } else if (primResult.kind === 'cylinder' && api.buildPrimitiveCylinderCommands) {
      const built = api.buildPrimitiveCylinderCommands(
        doc,
        scan.id,
        primResult,
        host.document.nextId,
      );
      host.document.store.dispatchBatch('Create fitted cylinder axis', built.commands);
      host.toast.show('Created Parts Axis & Center Point');
    } else if (primResult.kind === 'circle' && api.buildPrimitiveCircleCommands) {
      const built = api.buildPrimitiveCircleCommands(
        doc,
        scan.id,
        primResult,
        host.document.nextId,
      );
      host.document.store.dispatchBatch('Create fitted circle sketch', built.commands);
      host.toast.show('Created Parts Circle Sketch');
    }
  }, [host.document, host.toast, primResult, s.activeScan, s.feature]);
  return {
    primKind,
    setPrimKind: (k: ScanPrimitiveKind) => {
      setPrimKind(k);
      setPrimResult(null);
      setPrimError(null);
    },
    primTolMm,
    setPrimTolMm,
    primRegionSetId,
    setPrimRegionSetId,
    primResult,
    primError,
    runFitPrimitive,
    createPrimitiveReference,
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

/** Composes Phase 3 Registration (F2.2), Primitives (F3.4), and Sketch Fit/Offset (F3.2/F3.3). */
export function useScanPhase3FitActions(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  sliceResult: ScanSliceResult | null,
  exit: () => void,
) {
  const reg = useScanRegisterActions(host, bridge, s);
  const prim = usePrimitiveActions(host, bridge, s);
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
