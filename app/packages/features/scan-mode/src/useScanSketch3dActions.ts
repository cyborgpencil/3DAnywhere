import { useCallback, useState } from 'react';
import type { FeatureHostContext, Vec3, Vec3Mm } from '@3da/core';
import type {
  Scan3DSketchPoint,
  Scan3DSnapMode,
  ScanSketch3dChromeProps,
} from './scanSurfaceTypes';
import type { ScanSessionBridge, ScanSessionUiState } from './scanSessionBridge';

function useSketch3dCoreState() {
  const [snapMode, setSnapMode] = useState<Scan3DSnapMode>('closest');
  const [drawMode, setDrawMode] = useState<'tap' | 'stroke'>('tap');
  const [resampleSpacingMm, setResampleSpacingMm] = useState(2.0);
  const [toleranceMm, setToleranceMm] = useState(0.15);
  const [closed, setClosed] = useState(true);
  const [points, setPoints] = useState<readonly Scan3DSketchPoint[]>([]);
  const [curvePts, setCurvePts] = useState<readonly Vec3Mm[]>([]);
  const [metrics, setMetrics] = useState({ maxDistMm: 0, rmsDistMm: 0, withinTolPct: 100 });
  return {
    snapMode,
    setSnapMode,
    drawMode,
    setDrawMode,
    resampleSpacingMm,
    setResampleSpacingMm,
    toleranceMm,
    setToleranceMm,
    closed,
    setClosed,
    points,
    setPoints,
    curvePts,
    setCurvePts,
    metrics,
    setMetrics,
  };
}

function useRecomputeSketch3d(
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  st: ReturnType<typeof useSketch3dCoreState>,
) {
  return useCallback(
    async (
      rawPts: readonly Vec3Mm[],
      nextMode: Scan3DSnapMode,
      nextTol: number,
      nextClosed: boolean,
    ) => {
      const scan = s.activeScan;
      const rec = scan ? bridge.getScanRecord(scan) : undefined;
      if (!scan || !rec?.cloud.mesh || nextMode === 'off') {
        st.setPoints(
          rawPts.map((pt, idx) => ({
            id: `p${String(idx + 1)}`,
            point: pt,
            distanceMm: 0,
            snapped: false,
            pass: true,
          })),
        );
        st.setCurvePts(rawPts);
        st.setMetrics({ maxDistMm: 0, rmsDistMm: 0, withinTolPct: 100 });
        return;
      }
      const mod = await s.ensureLoaded();
      if (!mod.snapStrokeToScanMesh) return;
      const res = mod.snapStrokeToScanMesh(rec.cloud.mesh, scan.transform, rawPts, {
        mode: nextMode,
        resampleSpacingMm: st.resampleSpacingMm,
        simplifyTolMm: 0.05,
        closed: nextClosed,
        toleranceMm: nextTol,
      });
      st.setPoints(res.points);
      st.setCurvePts(res.resampledCurve);
      st.setMetrics({
        maxDistMm: res.maxDistMm,
        rmsDistMm: res.rmsDistMm,
        withinTolPct: res.withinTolPct,
      });
    },
    [bridge, s, st],
  );
}

/** Manages F4.1 BVH-snapped 3D sketch state, picking, and document creation. */
export function useSketch3dHandlers(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  onExit: () => void,
) {
  const st = useSketch3dCoreState();
  const recomputePoints = useRecomputeSketch3d(bridge, s, st);

  const onPickRay = useCallback(
    (origin: Vec3, dir: Vec3) => {
      const scan = s.activeScan;
      const rec = scan ? bridge.getScanRecord(scan) : undefined;
      if (!scan || !rec || !s.feature?.pickScanSurfacePoint) return;
      const hit = s.feature.pickScanSurfacePoint(rec.cloud, scan.transform, origin, dir);
      if (hit) {
        void recomputePoints(
          [...st.points.map((p) => p.point), hit.pointWorldMm],
          st.snapMode,
          st.toleranceMm,
          st.closed,
        );
      }
    },
    [bridge, recomputePoints, s.activeScan, s.feature, st],
  );

  const onCreateSketch3d = useCallback(async () => {
    const scan = s.activeScan;
    if (!scan || st.points.length < 2) return;
    const mod = await s.ensureLoaded();
    if (!mod.buildSnapped3DSketchCommands) return;
    const built = mod.buildSnapped3DSketchCommands(
      host.document.getDocument(),
      st.points.map((p) => p.point),
      st.closed,
      scan.id,
      host.document.nextId,
      { snapMode: st.snapMode },
    );
    host.document.store.dispatchBatch('Create scan 3D sketch', built.commands);
    host.toast.show(`Created 3D Sketch (${String(st.points.length)} pts)`);
  }, [host.document, host.toast, s, st]);

  return { ...st, recomputePoints, onPickRay, onCreateSketch3d, onExit };
}

function buildSketch3dPointCallbacks(sk: ReturnType<typeof useSketch3dHandlers>) {
  return {
    onAddFreePoint: (pt: Vec3Mm) => {
      void sk.recomputePoints(
        [...sk.points.map((p) => p.point), pt],
        sk.snapMode,
        sk.toleranceMm,
        sk.closed,
      );
    },
    onUpdatePoint: (idx: number, pt: Vec3Mm) => {
      void sk.recomputePoints(
        sk.points.map((p, i) => (i === idx ? pt : p.point)),
        sk.snapMode,
        sk.toleranceMm,
        sk.closed,
      );
    },
    onRemovePoint: (idx: number) => {
      void sk.recomputePoints(
        sk.points.filter((_, i) => i !== idx).map((p) => p.point),
        sk.snapMode,
        sk.toleranceMm,
        sk.closed,
      );
    },
    onClearPoints: () => {
      sk.setPoints([]);
      sk.setCurvePts([]);
      sk.setMetrics({ maxDistMm: 0, rmsDistMm: 0, withinTolPct: 100 });
    },
  };
}

/** Maps F4.1 handler state into panel props. */
export function buildSketch3dProps(
  s: ScanSessionUiState,
  bridge: ScanSessionBridge,
  sk: ReturnType<typeof useSketch3dHandlers>,
): ScanSketch3dChromeProps {
  const activeScanHasMesh = Boolean(s.activeScan && bridge.getScanRecord(s.activeScan)?.cloud.mesh);
  return {
    activeScanId: s.activeScan?.id ?? null,
    activeScanHasMesh,
    snapMode: sk.snapMode,
    drawMode: sk.drawMode,
    resampleSpacingMm: sk.resampleSpacingMm,
    toleranceMm: sk.toleranceMm,
    closed: sk.closed,
    points: sk.points,
    ...sk.metrics,
    ...buildSketch3dPointCallbacks(sk),
    onChangeSnapMode: (m) => {
      sk.setSnapMode(m);
      void sk.recomputePoints(
        sk.points.map((p) => p.point),
        m,
        sk.toleranceMm,
        sk.closed,
      );
    },
    onChangeDrawMode: sk.setDrawMode,
    onChangeResampleSpacing: sk.setResampleSpacingMm,
    onChangeTolerance: (t) => {
      sk.setToleranceMm(t);
      void sk.recomputePoints(
        sk.points.map((p) => p.point),
        sk.snapMode,
        t,
        sk.closed,
      );
    },
    onChangeClosed: (c) => {
      sk.setClosed(c);
      void sk.recomputePoints(
        sk.points.map((p) => p.point),
        sk.snapMode,
        sk.toleranceMm,
        c,
      );
    },
    onCreateSketch3d: () => {
      void sk.onCreateSketch3d();
    },
    onOpenInParts: sk.onExit,
    onClose: () => {
      s.setActiveTool(null);
    },
  };
}
