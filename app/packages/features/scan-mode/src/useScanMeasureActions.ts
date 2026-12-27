import { useCallback, useMemo, useState } from 'react';
import type { FeatureHostContext, NodeId, Vec3, Vec3Mm } from '@3da/core';
import {
  applyCaliperCalibrationToCloud,
  computeCaliperScaleFactor,
  measureAngle3D,
  measureCircleFrom3Points,
  measureDistance3D,
  measureScanGap,
  type PinnedScanMeasurement,
  type ScanAngleMeasurement,
  type ScanCircleMeasurement,
  type ScanDistanceMeasurement,
  type ScanGapMeasurement,
  type ScanMeasureToolKind,
} from './scanMeasure';
import type { ScanSessionBridge, ScanSessionUiState } from './scanSessionBridge';

type MeasureEvalState = {
  readonly distance: ScanDistanceMeasurement | null;
  readonly angle: ScanAngleMeasurement | null;
  readonly circle: ScanCircleMeasurement | null;
  readonly error: string | null;
};

function evaluateMeasurePicks(
  tool: ScanMeasureToolKind,
  picks: readonly Vec3[],
  gapError: string | null,
): MeasureEvalState {
  const p0 = picks[0];
  const p1 = picks[1];
  const p2 = picks[2];
  try {
    if (tool === 'distance' && p0 && p1) {
      return { distance: measureDistance3D(p0, p1), angle: null, circle: null, error: null };
    }
    if (tool === 'angle' && p0 && p1 && p2) {
      return { distance: null, angle: measureAngle3D(p0, p1, p2), circle: null, error: null };
    }
    if (tool === 'radius' && p0 && p1 && p2) {
      return {
        distance: null,
        angle: null,
        circle: measureCircleFrom3Points(p0, p1, p2),
        error: null,
      };
    }
    return { distance: null, angle: null, circle: null, error: gapError };
  } catch (err: unknown) {
    return {
      distance: null,
      angle: null,
      circle: null,
      error: err instanceof Error ? err.message : 'Measurement failed.',
    };
  }
}

function buildPinnedItem(
  id: string,
  tool: ScanMeasureToolKind,
  picks: readonly Vec3[],
  evalState: MeasureEvalState,
  gapResult: ScanGapMeasurement | null,
): { item: PinnedScanMeasurement; caliperMm?: number } | null {
  const p0 = picks[0];
  const p1 = picks[1];
  const p2 = picks[2];
  if (tool === 'distance' && evalState.distance && p0 && p1) {
    return {
      item: {
        id,
        kind: 'distance',
        label: `Dist ${evalState.distance.distanceMm.toFixed(2)} mm`,
        valueMmOrDeg: evalState.distance.distanceMm,
        anchorMm: evalState.distance.midpointMm,
        pointsMm: [p0, p1],
      },
      caliperMm: evalState.distance.distanceMm,
    };
  }
  if (tool === 'angle' && evalState.angle && p0 && p1 && p2) {
    return {
      item: {
        id,
        kind: 'angle',
        label: `Angle ${evalState.angle.angleDeg.toFixed(1)}°`,
        valueMmOrDeg: evalState.angle.angleDeg,
        anchorMm: p1,
        pointsMm: [p0, p1, p2],
      },
    };
  }
  if (tool === 'radius' && evalState.circle && p0 && p1 && p2) {
    return {
      item: {
        id,
        kind: 'radius',
        label: `Ø ${evalState.circle.diameterMm.toFixed(2)} mm`,
        valueMmOrDeg: evalState.circle.diameterMm,
        anchorMm: evalState.circle.centerMm,
        pointsMm: [p0, p1, p2],
        radiusMm: evalState.circle.radiusMm,
      },
      caliperMm: evalState.circle.diameterMm,
    };
  }
  if (tool === 'gap' && gapResult) {
    return {
      item: {
        id,
        kind: 'gap',
        label: `Gap ${gapResult.minGapMm.toFixed(2)} mm`,
        valueMmOrDeg: gapResult.minGapMm,
        anchorMm: {
          x: (gapResult.pointAMm.x + gapResult.pointBMm.x) * 0.5,
          y: (gapResult.pointAMm.y + gapResult.pointBMm.y) * 0.5,
          z: (gapResult.pointAMm.z + gapResult.pointBMm.z) * 0.5,
        },
        pointsMm: [gapResult.pointAMm, gapResult.pointBMm],
      },
      caliperMm: gapResult.minGapMm,
    };
  }
  return null;
}

function useMeasureLocalState() {
  const [measureTool, setMeasureTool] = useState<ScanMeasureToolKind>('distance');
  const [measurePicks, setMeasurePicks] = useState<readonly Vec3[]>([]);
  const [gapTargetScanId, setGapTargetScanId] = useState<NodeId | null>(null);
  const [gapResult, setGapResult] = useState<ScanGapMeasurement | null>(null);
  const [gapError, setGapError] = useState<string | null>(null);
  const [pinnedMeasures, setPinnedMeasures] = useState<readonly PinnedScanMeasurement[]>([]);
  const [caliperMeasuredMm, setCaliperMeasuredMm] = useState(0);
  const [caliperKnownMm, setCaliperKnownMm] = useState(0);
  return {
    measureTool,
    setMeasureToolState: setMeasureTool,
    measurePicks,
    setMeasurePicks,
    gapTargetScanId,
    setGapTargetScanId,
    gapResult,
    setGapResult,
    gapError,
    setGapError,
    pinnedMeasures,
    setPinnedMeasures,
    caliperMeasuredMm,
    setCaliperMeasuredMm,
    caliperKnownMm,
    setCaliperKnownMm,
  };
}

function useMeasureComputed(st: ReturnType<typeof useMeasureLocalState>) {
  const measureEval = useMemo(
    () => evaluateMeasurePicks(st.measureTool, st.measurePicks, st.gapError),
    [st.gapError, st.measurePicks, st.measureTool],
  );
  const caliperEval = useMemo(() => {
    if (st.caliperMeasuredMm <= 1e-4 || st.caliperKnownMm <= 1e-4) {
      return { factor: null, deltaPct: null };
    }
    try {
      return computeCaliperScaleFactor(st.caliperMeasuredMm, st.caliperKnownMm);
    } catch {
      return { factor: null, deltaPct: null };
    }
  }, [st.caliperKnownMm, st.caliperMeasuredMm]);
  return { measureEval, caliperEval };
}

function useMeasurePickAndGap(
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  st: ReturnType<typeof useMeasureLocalState>,
) {
  const computeGap = useCallback(() => {
    const scanA = s.activeScan;
    const scanB = s.scans.find((sc) => sc.id === st.gapTargetScanId);
    const recA = scanA ? bridge.getScanRecord(scanA) : undefined;
    const recB = scanB ? bridge.getScanRecord(scanB) : undefined;
    if (!scanA || !scanB || !recA || !recB) return;
    try {
      const gap = measureScanGap(recA.cloud, scanA.transform, recB.cloud, scanB.transform);
      st.setGapResult(gap);
      st.setGapError(null);
      st.setCaliperMeasuredMm(gap.minGapMm);
    } catch (err: unknown) {
      st.setGapResult(null);
      st.setGapError(err instanceof Error ? err.message : 'Gap computation failed.');
    }
  }, [bridge, s.activeScan, s.scans, st]);

  const handleMeasurePick = useCallback(
    (ptWorldMm: Vec3Mm): boolean => {
      if (st.measureTool === 'gap') return false;
      const cap = st.measureTool === 'distance' ? 2 : 3;
      st.setMeasurePicks((cur) => {
        const next = cur.length >= cap ? [ptWorldMm] : [...cur, ptWorldMm];
        const [a, b, c] = next;
        if (st.measureTool === 'distance' && a && b)
          st.setCaliperMeasuredMm(measureDistance3D(a, b).distanceMm);
        else if (st.measureTool === 'radius' && a && b && c) {
          try {
            st.setCaliperMeasuredMm(measureCircleFrom3Points(a, b, c).diameterMm);
          } catch {
            // Collinear error shown in panel.
          }
        }
        return next;
      });
      return true;
    },
    [st],
  );
  return { computeGap, handleMeasurePick };
}

/** State and callbacks for Scan Mode measurement (distance/angle/dia/gap) and caliper calibration. */
export function useScanMeasureActions(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
) {
  const st = useMeasureLocalState();
  const { measureEval, caliperEval } = useMeasureComputed(st);
  const { computeGap, handleMeasurePick } = useMeasurePickAndGap(bridge, s, st);

  const pinCurrentMeasurement = useCallback(() => {
    const built = buildPinnedItem(
      `m${String(st.pinnedMeasures.length + 1)}`,
      st.measureTool,
      st.measurePicks,
      measureEval,
      st.gapResult,
    );
    if (!built) return;
    st.setPinnedMeasures((cur) => [...cur, built.item]);
    if (built.caliperMm !== undefined) st.setCaliperMeasuredMm(built.caliperMm);
  }, [measureEval, st]);

  const applyCaliperCalibration = useCallback(async () => {
    const scan = s.activeScan;
    if (!scan || caliperEval.factor === null) return;
    if (scan.locked) {
      host.toast.show('Unlock scan before calibrating.', 'warn');
      return;
    }
    const rec = bridge.getScanRecord(scan);
    if (!rec) return;
    const mod = await s.ensureLoaded();
    const scaled = applyCaliperCalibrationToCloud(rec.cloud, caliperEval.factor);
    const nextFactor = (scan.scaleFactor ?? 1) * caliperEval.factor;
    bridge.applyCloudUpdate(
      mod,
      scan,
      scaled,
      { scaleFactor: nextFactor, cropBoxMm: null },
      'Caliper calibrate scan',
      `Calibrated ${scan.name} (×${caliperEval.factor.toFixed(4)})`,
    );
    st.setCaliperMeasuredMm(st.caliperKnownMm);
  }, [bridge, caliperEval.factor, host.toast, s, st]);

  return {
    measureTool: st.measureTool,
    setMeasureTool: (next: ScanMeasureToolKind) => {
      st.setMeasureToolState(next);
      st.setMeasurePicks([]);
      st.setGapError(null);
    },
    measurePicks: st.measurePicks,
    clearMeasurePicks: () => {
      st.setMeasurePicks([]);
      st.setGapError(null);
    },
    gapTargetScanId: st.gapTargetScanId,
    setGapTargetScanId: st.setGapTargetScanId,
    distanceResult: measureEval.distance,
    angleResult: measureEval.angle,
    circleResult: measureEval.circle,
    gapResult: st.gapResult,
    measureError: measureEval.error,
    computeGap,
    pinnedMeasures: st.pinnedMeasures,
    pinCurrentMeasurement,
    removePin: (id: string) => {
      st.setPinnedMeasures((cur) => cur.filter((p) => p.id !== id));
    },
    caliperMeasuredMm: st.caliperMeasuredMm,
    setCaliperMeasuredMm: st.setCaliperMeasuredMm,
    caliperKnownMm: st.caliperKnownMm,
    setCaliperKnownMm: st.setCaliperKnownMm,
    caliperFactor: caliperEval.factor,
    caliperDeltaPct: caliperEval.deltaPct,
    applyCaliperCalibration,
    handleMeasurePick,
  };
}
