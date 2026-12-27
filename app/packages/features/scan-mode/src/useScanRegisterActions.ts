import { useCallback, useState } from 'react';
import {
  updateScanNodeCommand,
  type FeatureHostContext,
  type NodeId,
  type ScanNode,
  type ScanTransform,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import type {
  IcpRegistrationResult,
  KabschRegistrationResult,
  ScanPointPair,
} from './scanRegistration';
import type { GlobalAlignResult, GlobalAlignScanEntry } from './scanGlobalAlign';
import { IDENTITY_SCAN_TRANSFORM } from './scanAlignmentMath';
import type { ScanSessionBridge, ScanSessionUiState } from './scanSessionBridge';
import type { RegisterPickMode, RegisterTab } from './ui/ScanRegisterPanel';

function transformLocalPoint(p: Vec3, t?: ScanTransform): Vec3 {
  if (!t) return p;
  const rx = (t.rotationDeg.x * Math.PI) / 180;
  const ry = (t.rotationDeg.y * Math.PI) / 180;
  const rz = (t.rotationDeg.z * Math.PI) / 180;
  let x = p.x * t.scale.x;
  let y = p.y * t.scale.y;
  let z = p.z * t.scale.z;
  const y1 = y * Math.cos(rx) - z * Math.sin(rx);
  const z1 = y * Math.sin(rx) + z * Math.cos(rx);
  y = y1;
  z = z1;
  const x2 = x * Math.cos(ry) + z * Math.sin(ry);
  const z2 = -x * Math.sin(ry) + z * Math.cos(ry);
  x = x2;
  z = z2;
  const x3 = x * Math.cos(rz) - y * Math.sin(rz);
  const y3 = x * Math.sin(rz) + y * Math.cos(rz);
  return { x: x3 + t.positionMm.x, y: y3 + t.positionMm.y, z: z + t.positionMm.z };
}

function useRegisterState(s: ScanSessionUiState) {
  const [movingScanId, setMovingScanId] = useState<NodeId | null>(null);
  const [fixedScanId, setFixedScanId] = useState<NodeId | null>(null);
  const [pickMode, setPickMode] = useState<RegisterPickMode>('off');
  const [pairs, setPairs] = useState<readonly ScanPointPair[]>([]);
  const [pendingMoving, setPendingMoving] = useState<readonly Vec3[]>([]);
  const [pendingFixed, setPendingFixed] = useState<readonly Vec3[]>([]);
  const [regionSetId, setRegionSetId] = useState<string | null>(null);
  const [maxDistanceMm, setMaxDistanceMm] = useState(12);
  const [kabschResult, setKabschResult] = useState<KabschRegistrationResult | null>(null);
  const [icpResult, setIcpResult] = useState<IcpRegistrationResult | null>(null);
  const [regError, setRegError] = useState<string | null>(null);
  const [regTab, setRegTab] = useState<RegisterTab>('pairwise');
  const [globalIncludedOverride, setGlobalIncludedOverride] = useState<readonly NodeId[] | null>(
    null,
  );
  const [globalFixedId, setGlobalFixedId] = useState<NodeId | null>(null);
  const [globalMaxDistMm, setGlobalMaxDistMm] = useState(10);
  const [globalMinOverlapPct, setGlobalMinOverlapPct] = useState(15);
  const [globalResult, setGlobalResult] = useState<GlobalAlignResult | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const effMovingId = movingScanId ?? s.activeScan?.id ?? s.scans[1]?.id ?? s.scans[0]?.id ?? null;
  const effFixedId =
    fixedScanId ?? s.scans.find((sc) => sc.id !== effMovingId)?.id ?? s.scans[0]?.id ?? null;
  const movingScan = s.scans.find((sc) => sc.id === effMovingId) ?? null;
  const fixedScan = s.scans.find((sc) => sc.id === effFixedId) ?? null;
  const includedIds =
    globalIncludedOverride ?? s.scans.filter((sc) => sc.visible).map((sc) => sc.id);
  const effGlobalFixedId =
    globalFixedId && includedIds.includes(globalFixedId)
      ? globalFixedId
      : (includedIds[0] ?? s.scans[0]?.id ?? null);
  return {
    regTab,
    setRegTab,
    includedIds,
    setGlobalIncludedOverride,
    effGlobalFixedId,
    setGlobalFixedId,
    globalMaxDistMm,
    setGlobalMaxDistMm,
    globalMinOverlapPct,
    setGlobalMinOverlapPct,
    globalResult,
    setGlobalResult,
    globalError,
    setGlobalError,
    effMovingId,
    effFixedId,
    movingScan,
    fixedScan,
    setMovingScanId,
    setFixedScanId,
    pickMode,
    setPickMode,
    pairs,
    setPairs,
    pendingMoving,
    setPendingMoving,
    pendingFixed,
    setPendingFixed,
    regionSetId,
    setRegionSetId,
    maxDistanceMm,
    setMaxDistanceMm,
    kabschResult,
    setKabschResult,
    icpResult,
    setIcpResult,
    regError,
    setRegError,
  };
}

function sampleSeedCorners(sc: ScanNode): Vec3[] {
  const b = sc.boundsMm;
  const local: Vec3[] = [
    { x: b.minX, y: b.minY, z: b.minZ },
    { x: b.maxX, y: b.minY, z: b.minZ },
    { x: (b.minX + b.maxX) * 0.5, y: b.maxY, z: b.maxZ },
  ];
  return local.map((p) => transformLocalPoint(p, sc.transform));
}

function useRegisterPairHandlers(st: ReturnType<typeof useRegisterState>) {
  const autoSeedPairs = useCallback(() => {
    if (!st.movingScan || !st.fixedScan) return;
    const mPts = sampleSeedCorners(st.movingScan);
    const fPts = sampleSeedCorners(st.fixedScan);
    const seeded: ScanPointPair[] = mPts.flatMap((mp, i) => {
      const fp = fPts[i];
      return fp ? [{ id: `p${String(i + 1)}`, movingPtMm: mp, fixedPtMm: fp }] : [];
    });
    st.setPairs(seeded);
    st.setPendingMoving([]);
    st.setPendingFixed([]);
    st.setRegError(null);
  }, [st]);
  const handleRegPick = useCallback(
    (ptWorldMm: Vec3Mm): boolean => {
      if (st.pickMode === 'off') return false;
      if (st.pickMode === 'moving') {
        const fPt = st.pendingFixed[0];
        if (fPt) {
          st.setPairs((c) => [
            ...c,
            { id: `p${String(c.length + 1)}`, movingPtMm: ptWorldMm, fixedPtMm: fPt },
          ]);
          st.setPendingFixed((c) => c.slice(1));
        } else {
          st.setPendingMoving((c) => [...c, ptWorldMm]);
        }
        return true;
      }
      const mPt = st.pendingMoving[0];
      if (mPt) {
        st.setPairs((c) => [
          ...c,
          { id: `p${String(c.length + 1)}`, movingPtMm: mPt, fixedPtMm: ptWorldMm },
        ]);
        st.setPendingMoving((c) => c.slice(1));
      } else {
        st.setPendingFixed((c) => [...c, ptWorldMm]);
      }
      return true;
    },
    [st],
  );
  return { autoSeedPairs, handleRegPick };
}

function useRegisterSolvers(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  st: ReturnType<typeof useRegisterState>,
) {
  const runKabsch = useCallback(() => {
    const fn = s.feature?.solveKabschRigidTransform;
    if (!st.movingScan || !fn) return;
    try {
      const res = fn(
        st.pairs.map((p) => p.movingPtMm),
        st.pairs.map((p) => p.fixedPtMm),
        st.movingScan.transform,
      );
      st.setKabschResult(res);
      st.setIcpResult(null);
      st.setRegError(null);
    } catch (err: unknown) {
      st.setRegError(err instanceof Error ? err.message : 'Kabsch alignment failed.');
    }
  }, [s.feature, st]);
  const runIcp = useCallback(() => {
    const fn = s.feature?.refineRegistrationIcp;
    if (!fn) return;
    if (!st.movingScan || !st.fixedScan || st.movingScan.id === st.fixedScan.id) {
      st.setRegError('Choose two distinct scans (Fixed and Moving).');
      return;
    }
    const recM = bridge.getScanRecord(st.movingScan);
    const recF = bridge.getScanRecord(st.fixedScan);
    if (!recM || !recF) return;
    const selSet = st.regionSetId
      ? host.document.getDocument().scanRe?.selections?.find((x) => x.id === st.regionSetId)
      : undefined;
    const filter = selSet ? new Set(selSet.triangleIndices) : undefined;
    const startTransform = st.kabschResult?.transform ?? st.movingScan.transform;
    try {
      const res = fn(recM.cloud, startTransform, recF.cloud, st.fixedScan.transform, {
        maxDistanceMm: st.maxDistanceMm,
        movingTriangleFilter: filter,
      });
      st.setIcpResult(res);
      st.setRegError(null);
    } catch (err: unknown) {
      st.setRegError(err instanceof Error ? err.message : 'ICP refinement failed.');
    }
  }, [bridge, host.document, s.feature, st]);
  const applyRegistration = useCallback(() => {
    const buildRec = s.feature?.buildRegistrationRecordCommand;
    const res = st.icpResult ?? st.kabschResult;
    if (!st.movingScan || !st.fixedScan || !res || !buildRec) return;
    if (st.movingScan.locked) {
      host.toast.show('Unlock moving scan before applying registration.', 'warn');
      return;
    }
    const stats = st.icpResult ?? {
      rmsErrorMm: res.rmsErrorMm,
      maxErrorMm: res.maxErrorMm,
      overlapPct: 100,
      inlierCount: st.pairs.length,
    };
    host.document.store.dispatchBatch('Register scan', [
      updateScanNodeCommand(st.movingScan.id, { transform: res.transform }, 'Register scan'),
      buildRec(st.movingScan.id, st.fixedScan.id, stats, host.document.nextId),
    ]);
    host.toast.show(`Registered ${st.movingScan.name} (RMS ${stats.rmsErrorMm.toFixed(3)} mm)`);
  }, [host.document, host.toast, s.feature, st]);
  return { runKabsch, runIcp, applyRegistration };
}

function useGlobalAlignHandlers(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  st: ReturnType<typeof useRegisterState>,
) {
  const toggleIncludeScan = useCallback(
    (id: NodeId) => {
      st.setGlobalIncludedOverride((cur) => {
        const base = cur ?? s.scans.filter((sc) => sc.visible).map((sc) => sc.id);
        return base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
      });
      st.setGlobalResult(null);
    },
    [s.scans, st],
  );

  const buildEntries = useCallback((): GlobalAlignScanEntry[] => {
    const out: GlobalAlignScanEntry[] = [];
    for (const id of st.includedIds) {
      const node = s.scans.find((sc) => sc.id === id);
      const rec = node ? bridge.getScanRecord(node) : undefined;
      if (!node || !rec) continue;
      out.push({
        scanId: node.id,
        name: node.name,
        cloud: rec.cloud,
        transform: node.transform ?? IDENTITY_SCAN_TRANSFORM,
        locked: node.locked,
      });
    }
    return out;
  }, [bridge, s.scans, st.includedIds]);

  const runGlobalAlign = useCallback(() => {
    const fn = s.feature?.runGlobalMultiScanAlignment;
    if (!fn || !st.effGlobalFixedId) return;
    const entries = buildEntries();
    try {
      const res = fn(entries, {
        fixedScanId: st.effGlobalFixedId,
        maxDistanceMm: st.globalMaxDistMm,
        minOverlapPct: st.globalMinOverlapPct,
      });
      st.setGlobalResult(res);
      st.setGlobalError(null);
    } catch (err: unknown) {
      st.setGlobalResult(null);
      st.setGlobalError(err instanceof Error ? err.message : 'Global alignment failed.');
    }
  }, [buildEntries, s.feature, st]);

  const applyGlobalAlign = useCallback(() => {
    const buildCmds = s.feature?.buildGlobalAlignCommands;
    if (!buildCmds || !st.globalResult) return;
    const cmds = buildCmds(buildEntries(), st.globalResult, host.document.nextId);
    if (cmds.length === 0) return;
    host.document.store.dispatchBatch('Global align scans', cmds);
    host.toast.show(
      `Globally aligned ${String(st.includedIds.length)} scans (RMS ${st.globalResult.finalMeanRmsMm.toFixed(3)} mm)`,
    );
  }, [buildEntries, host.document, host.toast, s.feature, st]);

  return { toggleIncludeScan, runGlobalAlign, applyGlobalAlign };
}

/** State and handlers for pairwise & global multi-scan registration (F2.2 + F2.4). */
export function useScanRegisterActions(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
) {
  const st = useRegisterState(s);
  const { autoSeedPairs, handleRegPick } = useRegisterPairHandlers(st);
  const { runKabsch, runIcp, applyRegistration } = useRegisterSolvers(host, bridge, s, st);
  const global = useGlobalAlignHandlers(host, bridge, s, st);
  return {
    regTab: st.regTab,
    setRegTab: st.setRegTab,
    movingScanId: st.effMovingId,
    fixedScanId: st.effFixedId,
    setMovingScanId: st.setMovingScanId,
    setFixedScanId: st.setFixedScanId,
    pickMode: st.pickMode,
    setPickMode: st.setPickMode,
    pairs: st.pairs,
    clearPairs: () => {
      st.setPairs([]);
      st.setPendingMoving([]);
      st.setPendingFixed([]);
      st.setKabschResult(null);
      st.setIcpResult(null);
    },
    autoSeedPairs,
    handleRegPick,
    regionSetId: st.regionSetId,
    setRegionSetId: st.setRegionSetId,
    maxDistanceMm: st.maxDistanceMm,
    setMaxDistanceMm: st.setMaxDistanceMm,
    kabschResult: st.kabschResult,
    icpResult: st.icpResult,
    regError: st.regError,
    runKabsch,
    runIcp,
    applyRegistration,
    globalIncludedIds: st.includedIds,
    globalFixedScanId: st.effGlobalFixedId,
    setGlobalFixedScanId: st.setGlobalFixedId,
    globalMaxDistMm: st.globalMaxDistMm,
    setGlobalMaxDistMm: st.setGlobalMaxDistMm,
    globalMinOverlapPct: st.globalMinOverlapPct,
    setGlobalMinOverlapPct: st.setGlobalMinOverlapPct,
    globalResult: st.globalResult,
    globalError: st.globalError,
    toggleIncludeScan: global.toggleIncludeScan,
    runGlobalAlign: global.runGlobalAlign,
    applyGlobalAlign: global.applyGlobalAlign,
  };
}
