import { useCallback, useMemo, useState } from 'react';
import {
  updateScanNodeCommand,
  type FeatureHostContext,
  type ScanNode,
  type ScanTransform,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import {
  IDENTITY_SCAN_TRANSFORM,
  buildDatumPlaneNodeCommand,
  computeAlignToViewTransform,
  computePcaAutoOrientTransform,
  solveDatum321Alignment,
  type Datum321Result,
  type DatumAxisName,
} from './scanAlignment';
import type { ScanSessionBridge, ScanSessionUiState } from './scanSessionBridge';
import type { ScanAlignTab, ScanDatumPickTarget } from './ui/ScanAlignPanel';

export function scanCentroidWorld(scan: ScanNode): Vec3Mm {
  const b = scan.boundsMm;
  const local = {
    x: (b.minX + b.maxX) * 0.5,
    y: (b.minY + b.maxY) * 0.5,
    z: (b.minZ + b.maxZ) * 0.5,
  };
  const t = scan.transform;
  if (!t) return local;
  return {
    x: local.x + t.positionMm.x,
    y: local.y + t.positionMm.y,
    z: local.z + t.positionMm.z,
  };
}

function evalDatum321(params: {
  readonly primaryPts: readonly Vec3[];
  readonly primaryAxis: DatumAxisName;
  readonly primaryFlip: boolean;
  readonly primaryOffsetMm: number;
  readonly secondaryPts: readonly Vec3[];
  readonly secondaryAxis: DatumAxisName;
  readonly secondaryFlip: boolean;
  readonly secondaryOffsetMm: number;
  readonly tertiaryPt: Vec3 | null;
  readonly currentTransform?: ScanTransform | undefined;
}): { result: Datum321Result | null; error: string | null } {
  const { primaryPts, secondaryPts, tertiaryPt } = params;
  if (primaryPts.length < 3 && secondaryPts.length < 2 && !tertiaryPt) {
    return { result: null, error: null };
  }
  const s0 = secondaryPts[0];
  const s1 = secondaryPts[1];
  try {
    const result = solveDatum321Alignment(
      {
        primary:
          primaryPts.length >= 3
            ? {
                kind: 'plane',
                points: primaryPts,
                targetAxis: params.primaryAxis,
                flip: params.primaryFlip,
                offsetMm: params.primaryOffsetMm,
              }
            : null,
        secondary:
          secondaryPts.length >= 2 && s0 && s1
            ? {
                kind: 'axis',
                p0: s0,
                p1: s1,
                targetAxis: params.secondaryAxis,
                flip: params.secondaryFlip,
                offsetMm: params.secondaryOffsetMm,
              }
            : null,
        tertiary: tertiaryPt
          ? { kind: 'point', point: tertiaryPt, offsetMm: { x: 0, y: 0, z: 0 } }
          : null,
      },
      params.currentTransform,
    );
    return { result, error: null };
  } catch (err: unknown) {
    return {
      result: null,
      error: err instanceof Error ? err.message : 'Invalid datum selection.',
    };
  }
}

function dispatchScanTransform(
  host: FeatureHostContext,
  activeScan: ScanNode,
  transform: ScanTransform,
  label: string,
  toast: string,
  setManualTransform?: (t: ScanTransform) => void,
) {
  setManualTransform?.(transform);
  host.document.store.dispatch(updateScanNodeCommand(activeScan.id, { transform }, label));
  host.toast.show(toast);
}

function useManualTransformCallbacks(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  activeScan: ScanNode | null,
  manualTransform: ScanTransform,
  setManualTransform: (t: ScanTransform) => void,
) {
  const guardUnlocked = useCallback((): ScanNode | null => {
    if (!activeScan) return null;
    if (activeScan.locked) {
      host.toast.show('Unlock scan before transforming.', 'warn');
      return null;
    }
    return activeScan;
  }, [activeScan, host.toast]);

  const applyManualTransform = useCallback(() => {
    const sc = guardUnlocked();
    if (sc)
      dispatchScanTransform(
        host,
        sc,
        manualTransform,
        'Transform scan',
        `Updated transform for ${sc.name}`,
      );
  }, [guardUnlocked, host, manualTransform]);

  const applyPcaAutoOrient = useCallback(() => {
    const sc = guardUnlocked();
    const rec = sc ? bridge.getScanRecord(sc) : undefined;
    if (!sc || !rec) return;
    try {
      const { transform } = computePcaAutoOrientTransform(
        rec.cloud.mesh?.positions ?? rec.cloud.positions,
        sc.transform,
      );
      dispatchScanTransform(
        host,
        sc,
        transform,
        'PCA auto-orient scan',
        `PCA auto-oriented ${sc.name}`,
        setManualTransform,
      );
    } catch (err: unknown) {
      host.toast.show(err instanceof Error ? err.message : 'PCA auto-orient failed.', 'warn');
    }
  }, [bridge, guardUnlocked, host, setManualTransform]);

  const applyAlignToView = useCallback(() => {
    const sc = guardUnlocked();
    if (!sc) return;
    const cam = host.viewport.getCamera();
    const fwd = {
      x: cam.target.x - cam.position.x,
      y: cam.target.y - cam.position.y,
      z: cam.target.z - cam.position.z,
    };
    const t = computeAlignToViewTransform(fwd, cam.up, scanCentroidWorld(sc), sc.transform);
    dispatchScanTransform(
      host,
      sc,
      t,
      'Align scan to view',
      `Aligned ${sc.name} to current view`,
      setManualTransform,
    );
  }, [guardUnlocked, host, setManualTransform]);

  const resetTransform = useCallback(() => {
    const sc = guardUnlocked();
    if (sc)
      dispatchScanTransform(
        host,
        sc,
        IDENTITY_SCAN_TRANSFORM,
        'Reset scan transform',
        `Reset transform for ${sc.name}`,
        setManualTransform,
      );
  }, [guardUnlocked, host, setManualTransform]);

  return { applyManualTransform, applyPcaAutoOrient, applyAlignToView, resetTransform };
}

function useDatumActions(
  host: FeatureHostContext,
  activeScan: ScanNode | null,
  datumPreview: Datum321Result | null,
  setManualTransform: (t: ScanTransform) => void,
  setPrimaryPts: (pts: readonly Vec3[]) => void,
  setTertiaryPt: (pt: Vec3 | null) => void,
) {
  const fitPrimaryFromScan = useCallback(() => {
    if (!activeScan) return;
    const b = activeScan.boundsMm;
    setPrimaryPts([
      { x: b.minX, y: b.minY, z: b.minZ },
      { x: b.maxX, y: b.minY, z: b.minZ },
      { x: (b.minX + b.maxX) * 0.5, y: b.maxY, z: b.minZ },
    ]);
  }, [activeScan, setPrimaryPts]);

  const useCentroidOrigin = useCallback(() => {
    if (!activeScan) return;
    setTertiaryPt(scanCentroidWorld(activeScan));
  }, [activeScan, setTertiaryPt]);

  const applyDatum321 = useCallback(() => {
    if (!activeScan || !datumPreview) return;
    if (activeScan.locked) {
      host.toast.show('Unlock scan before transforming.', 'warn');
      return;
    }
    setManualTransform(datumPreview.nextTransform);
    host.document.store.dispatch(
      updateScanNodeCommand(
        activeScan.id,
        { transform: datumPreview.nextTransform },
        'Apply 3-2-1 datum alignment',
      ),
    );
    host.toast.show(`Aligned ${activeScan.name} (${String(datumPreview.freeDofCount)} free DOF)`);
  }, [activeScan, datumPreview, host.document, host.toast, setManualTransform]);

  const createDatumPlane = useCallback(() => {
    if (!activeScan || !datumPreview) return;
    const { command } = buildDatumPlaneNodeCommand(
      host.document.getDocument(),
      datumPreview.datumFrame,
      `Datum Plane (${activeScan.name})`,
      host.document.nextId,
    );
    host.document.store.dispatch(command);
    host.toast.show(`Created Parts datum plane for ${activeScan.name}`);
  }, [activeScan, datumPreview, host.document, host.toast]);

  return { fitPrimaryFromScan, useCentroidOrigin, applyDatum321, createDatumPlane };
}

function useAlignLocalState() {
  const [alignTab, setAlignTab] = useState<ScanAlignTab>('manual');
  const [manualTransform, setManualTransform] = useState<ScanTransform>(IDENTITY_SCAN_TRANSFORM);
  const [primaryPts, setPrimaryPts] = useState<readonly Vec3[]>([]);
  const [primaryAxis, setPrimaryAxis] = useState<DatumAxisName>('Z');
  const [primaryFlip, setPrimaryFlip] = useState(false);
  const [primaryOffsetMm, setPrimaryOffsetMm] = useState(0);
  const [secondaryPts, setSecondaryPts] = useState<readonly Vec3[]>([]);
  const [secondaryAxis, setSecondaryAxis] = useState<DatumAxisName>('X');
  const [secondaryFlip, setSecondaryFlip] = useState(false);
  const [secondaryOffsetMm, setSecondaryOffsetMm] = useState(0);
  const [tertiaryPt, setTertiaryPt] = useState<Vec3 | null>(null);
  const [datumPickTarget, setDatumPickTarget] = useState<ScanDatumPickTarget>(null);
  return {
    alignTab,
    setAlignTab,
    manualTransform,
    setManualTransform,
    primaryPts,
    setPrimaryPts,
    primaryAxis,
    setPrimaryAxis,
    primaryFlip,
    togglePrimaryFlip: () => {
      setPrimaryFlip((v) => !v);
    },
    primaryOffsetMm,
    setPrimaryOffsetMm,
    secondaryPts,
    setSecondaryPts,
    secondaryAxis,
    setSecondaryAxis,
    secondaryFlip,
    toggleSecondaryFlip: () => {
      setSecondaryFlip((v) => !v);
    },
    secondaryOffsetMm,
    setSecondaryOffsetMm,
    tertiaryPt,
    setTertiaryPt,
    datumPickTarget,
    setDatumPickTarget,
  };
}

/** State and callbacks for Scan Mode Align (manual transform + 3-2-1 datum alignment). */
export function useScanAlignActions(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
) {
  const st = useAlignLocalState();
  const datumEval = useMemo(
    () =>
      evalDatum321({
        primaryPts: st.primaryPts,
        primaryAxis: st.primaryAxis,
        primaryFlip: st.primaryFlip,
        primaryOffsetMm: st.primaryOffsetMm,
        secondaryPts: st.secondaryPts,
        secondaryAxis: st.secondaryAxis,
        secondaryFlip: st.secondaryFlip,
        secondaryOffsetMm: st.secondaryOffsetMm,
        tertiaryPt: st.tertiaryPt,
        currentTransform: s.activeScan?.transform,
      }),
    [s.activeScan?.transform, st],
  );
  const manual = useManualTransformCallbacks(
    host,
    bridge,
    s.activeScan,
    st.manualTransform,
    st.setManualTransform,
  );
  const datum = useDatumActions(
    host,
    s.activeScan,
    datumEval.result,
    st.setManualTransform,
    st.setPrimaryPts,
    st.setTertiaryPt,
  );
  const handleDatumPick = useCallback(
    (ptWorldMm: Vec3Mm): boolean => {
      if (!st.datumPickTarget) return false;
      if (st.datumPickTarget === 'primary') st.setPrimaryPts((c) => [...c.slice(-2), ptWorldMm]);
      else if (st.datumPickTarget === 'secondary')
        st.setSecondaryPts((c) => [...c.slice(-1), ptWorldMm]);
      else {
        st.setTertiaryPt(ptWorldMm);
        st.setDatumPickTarget(null);
      }
      return true;
    },
    [st],
  );
  return {
    ...st,
    ...manual,
    ...datum,
    syncManualFromActive: useCallback(
      (scan: ScanNode | null) => {
        st.setManualTransform(scan?.transform ?? IDENTITY_SCAN_TRANSFORM);
      },
      [st],
    ),
    datumPreview: datumEval.result,
    datumError: datumEval.error,
    clearPrimary: () => {
      st.setPrimaryPts([]);
    },
    clearSecondary: () => {
      st.setSecondaryPts([]);
    },
    clearTertiary: () => {
      st.setTertiaryPt(null);
    },
    handleDatumPick,
  };
}
