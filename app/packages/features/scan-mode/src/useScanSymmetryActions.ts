import { useCallback, useEffect, useState } from 'react';
import type { FeatureHostContext, ScanNode, Vec3, Vec3Mm } from '@3da/core';
import type { ScanSessionBridge, ScanSessionUiState } from './scanSessionBridge';
import type { SymmetryPlaneResult, SymmetryPlaneSpec, SymmetrySeedMode } from './scanSymmetry';

function scanHalfSpanMm(scan: ScanNode): number {
  const b = scan.boundsMm;
  return Math.max(8, b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ) * 0.65;
}

function useSymmetryState() {
  const [symSeedMode, setSymSeedMode] = useState<SymmetrySeedMode>('X');
  const [symRegionSetId, setSymRegionSetId] = useState<string | null>(null);
  const [symTolMm, setSymTolMm] = useState(0.5);
  const [symOffsetDeltaMm, setSymOffsetDeltaMm] = useState(0);
  const [symTiltXDeg, setSymTiltXDeg] = useState(0);
  const [symTiltYDeg, setSymTiltYDeg] = useState(0);
  const [symShowMirror, setSymShowMirror] = useState(true);
  const [symPickActive, setSymPickActive] = useState(false);
  const [symPickPts, setSymPickPts] = useState<readonly Vec3Mm[]>([]);
  const [symBasePlane, setSymBasePlane] = useState<SymmetryPlaneSpec | null>(null);
  const [symResult, setSymResult] = useState<SymmetryPlaneResult | null>(null);
  const [symError, setSymError] = useState<string | null>(null);
  return {
    symSeedMode,
    setSymSeedMode,
    symRegionSetId,
    setSymRegionSetId,
    symTolMm,
    setSymTolMm,
    symOffsetDeltaMm,
    setSymOffsetDeltaMm,
    symTiltXDeg,
    setSymTiltXDeg,
    symTiltYDeg,
    setSymTiltYDeg,
    symShowMirror,
    setSymShowMirror,
    symPickActive,
    setSymPickActive,
    symPickPts,
    setSymPickPts,
    symBasePlane,
    setSymBasePlane,
    symResult,
    setSymResult,
    symError,
    setSymError,
  };
}

function useSymmetryEval(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  st: ReturnType<typeof useSymmetryState>,
) {
  const getFilter = useCallback((): ReadonlySet<number> | undefined => {
    if (!st.symRegionSetId) return undefined;
    const set = host.document
      .getDocument()
      .scanRe?.selections?.find((x) => x.id === st.symRegionSetId);
    return set ? new Set(set.triangleIndices) : undefined;
  }, [host.document, st.symRegionSetId]);

  const publishMirror = useCallback(
    (scan: ScanNode | null, res: SymmetryPlaneResult | null, show: boolean) => {
      if (!scan) return;
      if (show && res?.mirroredMesh) {
        bridge.setPreviewOverlay({ scanId: scan.id, heatmapMesh: res.mirroredMesh });
      } else {
        bridge.setPreviewOverlay(null);
      }
    },
    [bridge],
  );

  const evaluatePlane = useCallback(
    (plane: SymmetryPlaneSpec, optimize: boolean) => {
      const scan = s.activeScan;
      const rec = scan ? bridge.getScanRecord(scan) : undefined;
      const api = s.feature;
      if (!scan || !rec || !api) return;
      const opts = {
        toleranceMm: st.symTolMm,
        triangleFilter: getFilter(),
        includeMirroredMesh: st.symShowMirror,
      };
      try {
        const res = optimize
          ? api.optimizeSymmetryPlane?.(rec.cloud, scan.transform, plane, opts)
          : api.evaluateSymmetryPlane?.(rec.cloud, scan.transform, plane, opts);
        if (!res) return;
        st.setSymResult(res);
        if (optimize) {
          st.setSymBasePlane(res.plane);
          st.setSymOffsetDeltaMm(0);
          st.setSymTiltXDeg(0);
          st.setSymTiltYDeg(0);
        }
        st.setSymError(null);
        publishMirror(scan, res, st.symShowMirror);
      } catch (err: unknown) {
        st.setSymError(err instanceof Error ? err.message : 'Symmetry evaluation failed.');
      }
    },
    [bridge, getFilter, publishMirror, s.activeScan, s.feature, st],
  );

  return { getFilter, publishMirror, evaluatePlane };
}

function seedSymmetryPlaneHelper(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  st: ReturnType<typeof useSymmetryState>,
  evalApi: ReturnType<typeof useSymmetryEval>,
  modeOverride?: SymmetrySeedMode,
  ptsOverride?: readonly Vec3[],
): void {
  const scan = s.activeScan;
  const rec = scan ? bridge.getScanRecord(scan) : undefined;
  if (!scan || !rec || !s.feature?.seedSymmetryPlane) return;
  const cam = host.viewport.getCamera();
  const viewNormal = {
    x: cam.target.x - cam.position.x,
    y: cam.target.y - cam.position.y,
    z: cam.target.z - cam.position.z,
  };
  try {
    const plane = s.feature.seedSymmetryPlane(
      rec.cloud,
      scan.transform,
      { mode: modeOverride ?? st.symSeedMode, points: ptsOverride ?? st.symPickPts, viewNormal },
      evalApi.getFilter(),
    );
    st.setSymBasePlane(plane);
    st.setSymOffsetDeltaMm(0);
    st.setSymTiltXDeg(0);
    st.setSymTiltYDeg(0);
    st.setSymError(null);
    evalApi.evaluatePlane(plane, false);
  } catch (err: unknown) {
    st.setSymError(err instanceof Error ? err.message : 'Could not seed symmetry plane.');
  }
}

function toggleMirrorOverlayHelper(
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  st: ReturnType<typeof useSymmetryState>,
  evalApi: ReturnType<typeof useSymmetryEval>,
  next: boolean,
): void {
  st.setSymShowMirror(next);
  if (!next) {
    bridge.setPreviewOverlay(null);
    return;
  }
  if (!st.symResult?.plane || !s.activeScan || !s.feature?.evaluateSymmetryPlane) return;
  const rec = bridge.getScanRecord(s.activeScan);
  if (!rec) return;
  const updated = s.feature.evaluateSymmetryPlane(
    rec.cloud,
    s.activeScan.transform,
    st.symResult.plane,
    { toleranceMm: st.symTolMm, triangleFilter: evalApi.getFilter(), includeMirroredMesh: true },
  );
  st.setSymResult(updated);
  evalApi.publishMirror(s.activeScan, updated, true);
}

function useSymmetryCommands(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  st: ReturnType<typeof useSymmetryState>,
  evalApi: ReturnType<typeof useSymmetryEval>,
) {
  const runSeedSymmetry = useCallback(
    (modeOverride?: SymmetrySeedMode, ptsOverride?: readonly Vec3[]) => {
      seedSymmetryPlaneHelper(host, bridge, s, st, evalApi, modeOverride, ptsOverride);
    },
    [bridge, evalApi, host, s, st],
  );
  const toggleMirroredOverlay = useCallback(
    (next: boolean) => {
      toggleMirrorOverlayHelper(bridge, s, st, evalApi, next);
    },
    [bridge, evalApi, s, st],
  );
  const handleSymmetryPick = useCallback(
    (pt: Vec3Mm): boolean => {
      if (!st.symPickActive) return false;
      const need = st.symSeedMode === 'three-points' ? 3 : 2;
      st.setSymPickPts((cur) => {
        const next = cur.length >= need ? [pt] : [...cur, pt];
        if (next.length === need) {
          st.setSymPickActive(false);
          runSeedSymmetry(st.symSeedMode, next);
        }
        return next;
      });
      return true;
    },
    [runSeedSymmetry, st],
  );
  const createSymmetryDatumPlane = useCallback(() => {
    const scan = s.activeScan;
    if (!scan || !st.symResult || !s.feature?.buildSymmetryDatumPlaneCommands) return;
    const built = s.feature.buildSymmetryDatumPlaneCommands(
      host.document.getDocument(),
      scan.id,
      st.symResult,
      host.document.nextId,
      `Symmetry Plane (${scan.name})`,
    );
    host.document.store.dispatchBatch('Create symmetry datum plane', built.commands);
    host.toast.show(`Created Parts symmetry plane (RMS ${st.symResult.rmsErrorMm.toFixed(3)} mm)`);
  }, [host.document, host.toast, s.activeScan, s.feature, st.symResult]);
  return { runSeedSymmetry, toggleMirroredOverlay, handleSymmetryPick, createSymmetryDatumPlane };
}

/** State and handlers for Scan Mode Symmetry Plane (F2.3) with non-destructive mirrored overlay. */
export function useScanSymmetryActions(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
) {
  const st = useSymmetryState();
  const evalApi = useSymmetryEval(host, bridge, s, st);
  const cmds = useSymmetryCommands(host, bridge, s, st, evalApi);
  useEffect(() => {
    if ((s.activeTool !== 'align' || !st.symShowMirror) && st.symResult?.mirroredMesh) {
      bridge.setPreviewOverlay(null);
    }
  }, [bridge, s.activeTool, st.symResult?.mirroredMesh, st.symShowMirror]);
  return {
    symSeedMode: st.symSeedMode,
    setSymSeedMode: (mode: SymmetrySeedMode) => {
      st.setSymSeedMode(mode);
      st.setSymPickPts([]);
      st.setSymPickActive(mode === 'three-points' || mode === 'line');
      if (mode === 'X' || mode === 'Y' || mode === 'Z') cmds.runSeedSymmetry(mode);
    },
    symRegionSetId: st.symRegionSetId,
    setSymRegionSetId: st.setSymRegionSetId,
    symTolMm: st.symTolMm,
    setSymTolMm: st.setSymTolMm,
    symOffsetDeltaMm: st.symOffsetDeltaMm,
    symTiltXDeg: st.symTiltXDeg,
    symTiltYDeg: st.symTiltYDeg,
    symShowMirror: st.symShowMirror,
    symPickActive: st.symPickActive,
    toggleSymPick: () => {
      st.setSymPickActive((v) => !v);
    },
    symPickPts: st.symPickPts,
    symResult: st.symResult,
    symError: st.symError,
    symHalfSpanMm: s.activeScan ? scanHalfSpanMm(s.activeScan) : 22,
    runOptimizeSymmetry: () => {
      const base = st.symResult?.plane ?? st.symBasePlane;
      if (base) evalApi.evaluatePlane(base, true);
      else cmds.runSeedSymmetry();
    },
    applySymAdjustment: (off: number, tx: number, ty: number) => {
      st.setSymOffsetDeltaMm(off);
      st.setSymTiltXDeg(tx);
      st.setSymTiltYDeg(ty);
      if (st.symBasePlane && s.feature?.adjustSymmetryPlane) {
        evalApi.evaluatePlane(s.feature.adjustSymmetryPlane(st.symBasePlane, off, tx, ty), false);
      }
    },
    ...cmds,
  };
}
