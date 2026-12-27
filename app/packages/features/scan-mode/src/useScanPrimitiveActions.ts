import { useCallback, useState } from 'react';
import type { FeatureHostContext, NodeId, ScanNode } from '@3da/core';
import type { ExtendedFittedPrimitive } from './scanExtendedPrimitives';
import type {
  FittedPrimitiveEntry,
  PrimitiveConstraintKind,
  PrimitiveConstraintResult,
} from './scanPrimitiveConstraints';
import type {
  ScanModeFeatureApi,
  ScanSessionBridge,
  ScanSessionUiState,
} from './scanSessionBridge';
import type { ScanPrimitiveKind, ScanPrimitivesTab } from './ui/ScanPrimitivesPanel';

function dispatchPrimitiveRef(
  api: ScanModeFeatureApi,
  host: FeatureHostContext,
  scan: ScanNode,
  prim: ExtendedFittedPrimitive,
): { readonly createdIds: readonly NodeId[]; readonly label: string } | null {
  const doc = host.document.getDocument();
  if (prim.kind === 'plane' && api.buildPrimitivePlaneCommands) {
    const built = api.buildPrimitivePlaneCommands(doc, scan.id, prim, host.document.nextId);
    host.document.store.dispatchBatch('Create fitted plane', built.commands);
    return { createdIds: [built.planeId], label: 'Plane' };
  }
  if (prim.kind === 'cylinder' && api.buildPrimitiveCylinderCommands) {
    const built = api.buildPrimitiveCylinderCommands(doc, scan.id, prim, host.document.nextId);
    host.document.store.dispatchBatch('Create fitted cylinder axis', built.commands);
    return { createdIds: [built.axisId, built.pointId], label: 'Cylinder' };
  }
  if (prim.kind === 'circle' && api.buildPrimitiveCircleCommands) {
    const built = api.buildPrimitiveCircleCommands(doc, scan.id, prim, host.document.nextId);
    host.document.store.dispatchBatch('Create fitted circle sketch', built.commands);
    return { createdIds: [built.planeId, built.sketchId], label: 'Circle' };
  }
  if (prim.kind === 'cone' && api.buildPrimitiveConeCommands) {
    const built = api.buildPrimitiveConeCommands(doc, scan.id, prim, host.document.nextId);
    host.document.store.dispatchBatch('Create fitted cone refs', built.commands);
    return { createdIds: built.nodeIds, label: 'Cone' };
  }
  if (prim.kind === 'sphere' && api.buildPrimitiveSphereCommands) {
    const built = api.buildPrimitiveSphereCommands(doc, scan.id, prim, host.document.nextId);
    host.document.store.dispatchBatch('Create fitted sphere refs', built.commands);
    return { createdIds: built.nodeIds, label: 'Sphere' };
  }
  if (prim.kind === 'torus' && api.buildPrimitiveTorusCommands) {
    const built = api.buildPrimitiveTorusCommands(doc, scan.id, prim, host.document.nextId);
    host.document.store.dispatchBatch('Create fitted torus refs', built.commands);
    return { createdIds: built.nodeIds, label: 'Torus' };
  }
  return null;
}

function runFitByKind(
  api: ScanModeFeatureApi,
  kind: ScanPrimitiveKind,
  cloud: Parameters<NonNullable<ScanModeFeatureApi['fitPrimitivePlane']>>[0],
  transform: ScanNode['transform'],
  opts: { readonly toleranceMm: number; readonly triangleFilter?: ReadonlySet<number> | undefined },
): ExtendedFittedPrimitive | undefined {
  if (kind === 'plane') return api.fitPrimitivePlane?.(cloud, transform, opts);
  if (kind === 'cylinder') return api.fitPrimitiveCylinder?.(cloud, transform, opts);
  if (kind === 'circle') return api.fitPrimitiveCircle?.(cloud, transform, opts);
  if (kind === 'cone') return api.fitPrimitiveCone?.(cloud, transform, opts);
  if (kind === 'sphere') return api.fitPrimitiveSphere?.(cloud, transform, opts);
  return api.fitPrimitiveTorus?.(cloud, transform, opts);
}

interface ApplyConstraintArgs {
  readonly host: FeatureHostContext;
  readonly api: ScanModeFeatureApi;
  readonly scan: ScanNode;
  readonly anchor: FittedPrimitiveEntry;
  readonly target: FittedPrimitiveEntry;
  readonly conKind: PrimitiveConstraintKind;
  readonly conDistMm: number;
}

function runAndDispatchConstraint(args: ApplyConstraintArgs): PrimitiveConstraintResult | null {
  const { api, anchor, conDistMm, conKind, host, scan, target } = args;
  if (!api.applyPrimitiveConstraint || !api.buildConstrainedPrimitiveUpdateCommands) return null;
  const res = api.applyPrimitiveConstraint(anchor, target, conKind, { distanceMm: conDistMm });
  const cmds = api.buildConstrainedPrimitiveUpdateCommands(
    host.document.getDocument(),
    scan.id,
    target,
    res,
    host.document.nextId,
  );
  host.document.store.dispatchBatch(`Constrain ${target.name} ${conKind}`, cmds);
  return res;
}

function updateEntryConstrained(
  cur: readonly FittedPrimitiveEntry[],
  targetId: string,
  res: PrimitiveConstraintResult,
  conKind: PrimitiveConstraintKind,
): readonly FittedPrimitiveEntry[] {
  return cur.map((e) =>
    e.id === targetId
      ? {
          ...e,
          constrained: res.updatedTarget,
          constraintsApplied: [...e.constraintsApplied, conKind],
        }
      : e,
  );
}

function resetEntryConstrained(
  cur: readonly FittedPrimitiveEntry[],
  targetId: string,
): readonly FittedPrimitiveEntry[] {
  return cur.map((e) =>
    e.id === targetId ? { ...e, constrained: e.unconstrained, constraintsApplied: [] } : e,
  );
}

function usePrimitiveConstraintState(
  host: FeatureHostContext,
  s: ScanSessionUiState,
  fittedList: readonly FittedPrimitiveEntry[],
  setFittedList: (
    fn: (cur: readonly FittedPrimitiveEntry[]) => readonly FittedPrimitiveEntry[],
  ) => void,
  setPrimResult: (r: ExtendedFittedPrimitive | null) => void,
) {
  const [conAnchorId, setConAnchorId] = useState<string | null>(null);
  const [conTargetId, setConTargetId] = useState<string | null>(null);
  const [conKind, setConKind] = useState<PrimitiveConstraintKind>('coaxial');
  const [conDistMm, setConDistMm] = useState(10);
  const [conResult, setConResult] = useState<PrimitiveConstraintResult | null>(null);
  const [conError, setConError] = useState<string | null>(null);
  const effAnchorId = conAnchorId ?? fittedList[0]?.id ?? null;
  const effTargetId = conTargetId ?? fittedList[1]?.id ?? null;
  const applyConstraint = useCallback(() => {
    if (!s.feature || !s.activeScan) return;
    const anchor = fittedList.find((x) => x.id === effAnchorId);
    const target = fittedList.find((x) => x.id === effTargetId);
    if (!anchor || !target || anchor.id === target.id) {
      setConError('Choose two distinct fitted primitives.');
      return;
    }
    try {
      const res = runAndDispatchConstraint({
        host,
        api: s.feature,
        scan: s.activeScan,
        anchor,
        target,
        conKind,
        conDistMm,
      });
      if (!res) return;
      setFittedList((cur) => updateEntryConstrained(cur, target.id, res, conKind));
      setPrimResult(res.updatedTarget);
      setConResult(res);
      setConError(null);
      host.toast.show(`Applied ${conKind} to ${target.name}`);
    } catch (err: unknown) {
      setConError(err instanceof Error ? err.message : 'Constraint failed.');
    }
  }, [
    conDistMm,
    conKind,
    effAnchorId,
    effTargetId,
    fittedList,
    host,
    s.activeScan,
    s.feature,
    setFittedList,
    setPrimResult,
  ]);
  const resetTargetConstraint = useCallback(() => {
    const target = fittedList.find((x) => x.id === effTargetId);
    if (!target) return;
    setFittedList((cur) => resetEntryConstrained(cur, target.id));
    setPrimResult(target.unconstrained);
    setConResult(null);
    setConError(null);
    host.toast.show(`Reset ${target.name} to unconstrained fit`);
  }, [effTargetId, fittedList, host.toast, setFittedList, setPrimResult]);
  return {
    conAnchorId: effAnchorId,
    setConAnchorId,
    conTargetId: effTargetId,
    setConTargetId,
    conKind,
    setConKind,
    conDistMm,
    setConDistMm,
    conResult,
    conError,
    applyConstraint,
    resetTargetConstraint,
  };
}

/** State & handlers for basic + extended primitives (F3.4 + F3.7) and design-intent constraints. */
export function useScanPrimitiveActions(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
) {
  const [primTab, setPrimTab] = useState<ScanPrimitivesTab>('fit');
  const [primKind, setPrimKind] = useState<ScanPrimitiveKind>('cylinder');
  const [primTolMm, setPrimTolMm] = useState(0.5);
  const [primRegionSetId, setPrimRegionSetId] = useState<string | null>(null);
  const [primResult, setPrimResult] = useState<ExtendedFittedPrimitive | null>(null);
  const [primError, setPrimError] = useState<string | null>(null);
  const [fittedList, setFittedList] = useState<readonly FittedPrimitiveEntry[]>([]);
  const con = usePrimitiveConstraintState(host, s, fittedList, setFittedList, setPrimResult);
  const runFitPrimitive = useCallback(() => {
    const scan = s.activeScan;
    const rec = scan ? bridge.getScanRecord(scan) : undefined;
    if (!scan || !rec || !s.feature) return;
    const selSet = primRegionSetId
      ? host.document.getDocument().scanRe?.selections?.find((x) => x.id === primRegionSetId)
      : undefined;
    try {
      const fit = runFitByKind(s.feature, primKind, rec.cloud, scan.transform, {
        toleranceMm: primTolMm,
        triangleFilter: selSet ? new Set(selSet.triangleIndices) : undefined,
      });
      setPrimResult(fit ?? null);
      setPrimError(null);
    } catch (err: unknown) {
      setPrimResult(null);
      setPrimError(err instanceof Error ? err.message : 'Primitive fit failed.');
    }
  }, [bridge, host.document, primKind, primRegionSetId, primTolMm, s.activeScan, s.feature]);
  const createPrimitiveReference = useCallback(() => {
    if (!s.activeScan || !primResult || !s.feature) return;
    const d = dispatchPrimitiveRef(s.feature, host, s.activeScan, primResult);
    if (!d) return;
    const entry: FittedPrimitiveEntry = {
      id: `prim-${String(fittedList.length + 1)}`,
      name: `${d.label} ${String(fittedList.length + 1)}`,
      scanId: s.activeScan.id,
      unconstrained: primResult,
      constrained: primResult,
      createdNodeIds: d.createdIds,
      constraintsApplied: [],
    };
    setFittedList((cur) => [...cur, entry]);
    if (!con.conAnchorId) con.setConAnchorId(entry.id);
    else con.setConTargetId(entry.id);
    host.toast.show(`Created Parts ${d.label} reference from scan fit`);
  }, [con, fittedList.length, host, primResult, s.activeScan, s.feature]);
  return {
    primTab,
    setPrimTab,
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
    fittedList,
    ...con,
  };
}
