import { useCallback, useMemo, useState } from 'react';
import { getMeshBodies, type FeatureHostContext } from '@3da/core';
import { classifyBooleanRoute, inspectTriangleMeshWatertight } from './scanHybridBoolean';
import type { ScanSessionBridge, ScanSessionUiState } from './scanSessionBridge';
import { collectSolidTargetChoices } from './scanSolidCommands';
import type {
  HybridBooleanBodyRef,
  HybridBooleanOp,
  ScanHybridBooleanChromeProps,
} from './scanSolidTypes';

export function collectHybridBooleanBodies(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
): HybridBooleanBodyRef[] {
  const doc = host.document.getDocument();
  const out: HybridBooleanBodyRef[] = [];
  for (const solid of collectSolidTargetChoices(doc)) {
    out.push({
      id: `brep:${solid.featureId}`,
      kind: 'brep',
      name: solid.name,
      featureId: solid.featureId,
      bodyId: solid.bodyId,
      watertight: true,
    });
  }
  for (const body of getMeshBodies(doc)) {
    out.push({
      id: `mesh:${body.id}`,
      kind: 'mesh',
      name: body.name,
      bodyId: body.id,
      watertight: true,
    });
  }
  for (const scan of s.scans) {
    const rec = bridge.getScanRecord(scan);
    if (!rec?.cloud.mesh) continue;
    const diag = inspectTriangleMeshWatertight(rec.cloud.mesh.positions, rec.cloud.mesh.indices);
    out.push({
      id: `scan:${scan.id}`,
      kind: 'scan',
      name: scan.name,
      scanId: scan.id,
      watertight: diag.watertight,
      triangleCount: diag.triangleCount,
    });
  }
  return out;
}

async function runHybridApply(args: {
  readonly host: FeatureHostContext;
  readonly bridge: ScanSessionBridge;
  readonly operation: HybridBooleanOp;
  readonly effTarget: HybridBooleanBodyRef | null;
  readonly effTool: HybridBooleanBodyRef | null;
  readonly clearanceMm: number;
  readonly keepTools: boolean;
  readonly buildClosedCutter: boolean;
  readonly cutterThicknessMm: number;
  readonly flipCutter: boolean;
  readonly setBusy: (v: boolean) => void;
  readonly setProgressPct: (v: number) => void;
  readonly setLastStatus: (v: string | null) => void;
  readonly setLastError: (v: string | null) => void;
}): Promise<void> {
  if (!args.effTarget || !args.effTool || args.effTarget.id === args.effTool.id) {
    args.setLastError('Pick two distinct bodies.');
    return;
  }
  if (!args.bridge.executeHybridBoolean) {
    args.setLastError('Hybrid Boolean bridge unavailable.');
    return;
  }
  args.setLastError(null);
  args.setLastStatus(null);
  args.setBusy(true);
  args.setProgressPct(5);
  try {
    const res = await args.bridge.executeHybridBoolean(
      {
        operation: args.operation,
        target: args.effTarget,
        tool: args.effTool,
        clearanceMm: args.operation === 'subtract' ? args.clearanceMm : 0,
        keepTools: args.keepTools,
        buildClosedCutter: args.buildClosedCutter,
        cutterThicknessMm: args.cutterThicknessMm,
        flipCutter: args.flipCutter,
      },
      args.setProgressPct,
    );
    args.setLastStatus(res.message);
    args.host.toast.show(res.message, 'success');
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Hybrid Boolean failed.';
    args.setLastError(msg);
    args.host.toast.show(msg, 'warn');
  } finally {
    args.setBusy(false);
  }
}

function useHybridFormState() {
  const [operation, setOperation] = useState<HybridBooleanOp>('subtract');
  const [targetId, setTargetId] = useState<string | null>(null);
  const [toolId, setToolId] = useState<string | null>(null);
  const [clearanceMm, setClearanceMm] = useState(0);
  const [keepTools, setKeepTools] = useState(true);
  const [buildClosedCutter, setBuildClosedCutter] = useState(false);
  const [cutterThicknessMm, setCutterThicknessMm] = useState(4);
  const [flipCutter, setFlipCutter] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [lastStatus, setLastStatus] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  return {
    operation,
    setOperation,
    targetId,
    setTargetId,
    toolId,
    setToolId,
    clearanceMm,
    setClearanceMm,
    keepTools,
    setKeepTools,
    buildClosedCutter,
    setBuildClosedCutter,
    cutterThicknessMm,
    setCutterThicknessMm,
    flipCutter,
    setFlipCutter,
    busy,
    setBusy,
    progressPct,
    setProgressPct,
    lastStatus,
    setLastStatus,
    lastError,
    setLastError,
  };
}

/** Hybrid Boolean state & worker action hook for Scan Mode Phase 4 (`F5.5`). */
export function useScanHybridBoolActions(deps: {
  readonly host: FeatureHostContext;
  readonly bridge: ScanSessionBridge;
  readonly s: ScanSessionUiState;
  readonly onExitToParts: () => void;
}): {
  readonly hybridBooleanProps: ScanHybridBooleanChromeProps;
  readonly hybridBodyCount: number;
  readonly busy: boolean;
  readonly route: 'brep-native' | 'hybrid-mesh';
  readonly clearanceMm: number;
} {
  const { host, bridge, s, onExitToParts } = deps;
  const f = useHybridFormState();
  const bodies = useMemo(() => collectHybridBooleanBodies(host, bridge, s), [bridge, host, s]);
  const effTargetId = f.targetId ?? bodies[0]?.id ?? null;
  const effToolId = f.toolId ?? bodies.find((b) => b.id !== effTargetId)?.id ?? null;
  const effTarget = bodies.find((b) => b.id === effTargetId) ?? null;
  const effTool = bodies.find((b) => b.id === effToolId) ?? null;
  const route = classifyBooleanRoute(effTarget, effTool, f.clearanceMm);
  const onApply = useCallback(() => {
    void runHybridApply({ host, bridge, effTarget, effTool, ...f });
  }, [bridge, effTarget, effTool, f, host]);
  const hybridBooleanProps: ScanHybridBooleanChromeProps = {
    bodies,
    operation: f.operation,
    targetId: effTargetId,
    toolId: effToolId,
    clearanceMm: f.clearanceMm,
    keepTools: f.keepTools,
    buildClosedCutter: f.buildClosedCutter,
    cutterThicknessMm: f.cutterThicknessMm,
    flipCutter: f.flipCutter,
    route,
    toolIsOpenScan: effTool?.kind === 'scan' && effTool.watertight === false,
    targetIsOpenScan: effTarget?.kind === 'scan' && effTarget.watertight === false,
    busy: f.busy,
    progressPct: f.progressPct,
    lastStatus: f.lastStatus,
    lastError: f.lastError,
    onChangeOperation: f.setOperation,
    onChangeTargetId: f.setTargetId,
    onChangeToolId: f.setToolId,
    onChangeClearanceMm: f.setClearanceMm,
    onChangeKeepTools: f.setKeepTools,
    onChangeBuildClosedCutter: f.setBuildClosedCutter,
    onChangeCutterThicknessMm: f.setCutterThicknessMm,
    onChangeFlipCutter: f.setFlipCutter,
    onApply,
    onCancelJob: () => {
      bridge.cancelHybridBoolean?.();
      f.setBusy(false);
    },
    onOpenInParts: () => {
      onExitToParts();
      bridge.openPartsTool?.('boolean');
    },
    onClose: () => {
      s.setActiveTool(null);
    },
  };
  return {
    hybridBooleanProps,
    hybridBodyCount: bodies.length,
    busy: f.busy,
    route,
    clearanceMm: f.clearanceMm,
  };
}
