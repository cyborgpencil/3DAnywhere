import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FeatureHostContext, NodeId } from '@3da/core';
import type { ScanSessionBridge, ScanSessionUiState } from './scanSessionBridge';
import {
  collectClosedProjectSketches,
  collectExactScanBridgePoints,
  collectFittedMountReferences,
  collectSolidTargetChoices,
} from './scanSolidCommands';
import {
  applyBuildSolidAction,
  applyJoinSolidAction,
  type SolidsApplyContext,
} from './scanSolidsApplyHelpers';
import type {
  ScanBuildKind,
  ScanClosedSketchChoice,
  ScanExactBridgePointChoice,
  ScanHybridBooleanChromeProps,
  ScanJoinKind,
  ScanMountReferenceChoice,
  ScanSolidTab,
  ScanSolidsChromeProps,
} from './scanSolidTypes';
import { useScanHybridBoolActions } from './useScanHybridBoolActions';
import { buildSolidsProps, useBuildFormState, useJoinFormState } from './useScanSolidsFormState';
import { useScanSolidsP1Actions } from './useScanSolidsP1Actions';

export type ScanSolidsActionsDeps = {
  readonly host: FeatureHostContext;
  readonly bridge: ScanSessionBridge;
  readonly s: ScanSessionUiState;
  readonly onExitToParts: () => void;
};

function resolveDocPlaneFrame(host: FeatureHostContext, planeId: NodeId) {
  const node = host.document.getDocument().nodes[planeId];
  if (node?.kind === 'plane') {
    const { normal: n, xAxis: x, originMm: origin } = node;
    return {
      origin,
      xAxis: x,
      yAxis: { x: n.y * x.z - n.z * x.y, y: n.z * x.x - n.x * x.z, z: n.x * x.y - n.y * x.x },
      normal: n,
    };
  }
  if (planeId === 'plane-xz')
    return {
      origin: { x: 0, y: 0, z: 0 },
      xAxis: { x: 1, y: 0, z: 0 },
      yAxis: { x: 0, y: 0, z: 1 },
      normal: { x: 0, y: -1, z: 0 },
    };
  if (planeId === 'plane-yz')
    return {
      origin: { x: 0, y: 0, z: 0 },
      xAxis: { x: 0, y: 1, z: 0 },
      yAxis: { x: 0, y: 0, z: 1 },
      normal: { x: 1, y: 0, z: 0 },
    };
  return {
    origin: { x: 0, y: 0, z: 0 },
    xAxis: { x: 1, y: 0, z: 0 },
    yAxis: { x: 0, y: 1, z: 0 },
    normal: { x: 0, y: 0, z: 1 },
  };
}

function useSolidsOverlaySync(
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  tab: ScanSolidTab,
  buildKind: ScanBuildKind,
  joinKind: ScanJoinKind,
  bridgeStartObj: ScanExactBridgePointChoice | null,
  bridgeEndObj: ScanExactBridgePointChoice | null,
  mountRefObj: ScanMountReferenceChoice | null,
  route: 'brep-native' | 'hybrid-mesh',
  clearanceMm: number,
  reliefPins: readonly {
    readonly id: string;
    readonly label: string;
    readonly positionMm: { readonly x: number; readonly y: number; readonly z: number };
  }[],
  patternGhosts: readonly {
    readonly id: string;
    readonly label: string;
    readonly positionMm: { readonly x: number; readonly y: number; readonly z: number };
  }[],
): void {
  useEffect(() => {
    if (!bridge.setSolidsOverlay) return;
    if (!s.active || (s.activeTool !== 'solids' && s.activeTool !== 'hybrid-boolean')) {
      bridge.setSolidsOverlay(null);
      return;
    }
    const hybridBadge =
      s.activeTool === 'hybrid-boolean' && route === 'hybrid-mesh' && s.activeScan
        ? {
            positionMm: {
              x: (s.activeScan.boundsMm.minX + s.activeScan.boundsMm.maxX) * 0.5,
              y: (s.activeScan.boundsMm.minY + s.activeScan.boundsMm.maxY) * 0.5,
              z: s.activeScan.boundsMm.maxZ + 4,
            },
            label: clearanceMm > 0 ? `Mesh-only (+${String(clearanceMm)} mm)` : 'Mesh-only output',
          }
        : null;
    bridge.setSolidsOverlay({
      active: true,
      bridgeStart:
        s.activeTool === 'solids' && tab === 'join' && joinKind === 'bridge' && bridgeStartObj
          ? { label: `P1 · ${bridgeStartObj.label}`, positionMm: bridgeStartObj.worldMm }
          : null,
      bridgeEnd:
        s.activeTool === 'solids' && tab === 'join' && joinKind === 'bridge' && bridgeEndObj
          ? { label: `P2 · ${bridgeEndObj.label}`, positionMm: bridgeEndObj.worldMm }
          : null,
      mountAxis:
        s.activeTool === 'solids' &&
        tab === 'build' &&
        (buildKind === 'hole' || buildKind === 'slot' || buildKind === 'boss') &&
        mountRefObj
          ? { originMm: mountRefObj.originMm, normal: mountRefObj.normal, label: mountRefObj.name }
          : null,
      hybridBadge,
      reliefPins,
      patternGhosts,
    });
  }, [
    bridge,
    bridgeEndObj,
    bridgeStartObj,
    buildKind,
    clearanceMm,
    joinKind,
    mountRefObj,
    patternGhosts,
    reliefPins,
    route,
    s.active,
    s.activeScan,
    s.activeTool,
    tab,
  ]);
}

function useSolidsCollections(host: FeatureHostContext, bridge: ScanSessionBridge) {
  const doc = host.document.getDocument();
  const closedSketches = useMemo(() => collectClosedProjectSketches(doc), [doc]);
  const mountRefs = useMemo(() => collectFittedMountReferences(doc), [doc]);
  const solidTargets = useMemo(() => collectSolidTargetChoices(doc), [doc]);
  const bridgePoints = useMemo(
    () =>
      collectExactScanBridgePoints(doc, (pid) =>
        bridge.resolvePlaneFrame ? bridge.resolvePlaneFrame(pid) : resolveDocPlaneFrame(host, pid),
      ),
    [bridge, doc, host],
  );
  return { closedSketches, mountRefs, solidTargets, bridgePoints };
}

function useSolidsApplyCallback(args: {
  readonly host: FeatureHostContext;
  readonly bridge: ScanSessionBridge;
  readonly scanId: NodeId | null;
  readonly tab: ScanSolidTab;
  readonly closedSketches: readonly ScanClosedSketchChoice[];
  readonly effectiveSketchId: NodeId | null;
  readonly mountRefObj: ScanMountReferenceChoice | null;
  readonly bridgeStartObj: ScanExactBridgePointChoice | null;
  readonly bridgeEndObj: ScanExactBridgePointChoice | null;
  readonly onExitToParts: () => void;
  readonly b: ReturnType<typeof useBuildFormState>;
  readonly j: ReturnType<typeof useJoinFormState>;
  readonly setLastStatus: (v: string | null) => void;
  readonly setLastError: (v: string | null) => void;
}) {
  const {
    host,
    bridge,
    scanId,
    tab,
    closedSketches,
    effectiveSketchId,
    mountRefObj,
    bridgeStartObj,
    bridgeEndObj,
    onExitToParts,
    b,
    j,
    setLastStatus,
    setLastError,
  } = args;
  return useCallback(() => {
    setLastError(null);
    setLastStatus(null);
    const ctx: SolidsApplyContext = {
      host,
      bridge,
      scanId,
      closedSketches,
      effectiveSketchId,
      mountRefObj,
      bridgeStartObj,
      bridgeEndObj,
      onExitToParts,
      ...b,
      ...j,
    };
    const outcome = tab === 'build' ? applyBuildSolidAction(ctx) : applyJoinSolidAction(ctx);
    if (outcome.ok) setLastStatus(outcome.status);
    else setLastError(outcome.error);
  }, [
    b,
    bridge,
    bridgeEndObj,
    bridgeStartObj,
    closedSketches,
    effectiveSketchId,
    host,
    j,
    mountRefObj,
    onExitToParts,
    scanId,
    setLastError,
    setLastStatus,
    tab,
  ]);
}

function useSolidsBaseContext(deps: ScanSolidsActionsDeps) {
  const { host, bridge } = deps;
  const [tab, setTab] = useState<ScanSolidTab>('build');
  const [lastStatus, setLastStatus] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const b = useBuildFormState();
  const j = useJoinFormState();
  const hybrid = useScanHybridBoolActions(deps);
  const cols = useSolidsCollections(host, bridge);
  return { tab, setTab, lastStatus, setLastStatus, lastError, setLastError, b, j, hybrid, ...cols };
}

function buildMergedSolidsProps(
  ctx: ReturnType<typeof useSolidsBaseContext>,
  p1: ReturnType<typeof useScanSolidsP1Actions>,
  effectiveSketchId: string | null,
  effectiveMountRefId: string | null,
  onApply: () => void,
  bridge: ScanSolidsActionsDeps['bridge'],
  s: ScanSolidsActionsDeps['s'],
  onExitToParts: () => void,
): ScanSolidsChromeProps {
  return {
    ...buildSolidsProps({
      tab: ctx.tab,
      setTab: ctx.setTab,
      b: ctx.b,
      j: ctx.j,
      closedSketches: ctx.closedSketches,
      mountRefs: ctx.mountRefs,
      bridgePoints: ctx.bridgePoints,
      solidTargets: ctx.solidTargets,
      effectiveSketchId,
      effectiveMountRefId,
      lastStatus: ctx.lastStatus,
      lastError: ctx.lastError,
      busy: ctx.hybrid.busy,
      onApply,
      onOpenInParts: (tool) => {
        onExitToParts();
        bridge.openPartsTool?.(tool);
      },
      onClose: () => {
        s.setActiveTool(null);
      },
    }),
    p1: p1.p1Slice,
  };
}

function useMergedApplyCallback(
  ctx: ReturnType<typeof useSolidsBaseContext>,
  onApplyBase: () => void,
  applyP1Action: ReturnType<typeof useScanSolidsP1Actions>['applyP1Action'],
): () => void {
  return useCallback(() => {
    if (ctx.tab !== 'carry' && ctx.tab !== 'relief') {
      onApplyBase();
      return;
    }
    ctx.setLastError(null);
    ctx.setLastStatus(null);
    void applyP1Action().then((res) => {
      if (res.ok) ctx.setLastStatus(res.status);
      else ctx.setLastError(res.error);
    });
  }, [applyP1Action, ctx, onApplyBase]);
}

/** Feature hook backing Scan Mode Solids (`Build`, `Join`, `Parts+`, `Relief`) and `Hybrid Bool`. */
export function useScanSolidsActions(deps: ScanSolidsActionsDeps): {
  readonly solidsProps: ScanSolidsChromeProps;
  readonly hybridBooleanProps: ScanHybridBooleanChromeProps;
  readonly hybridBodyCount: number;
  readonly reliefBrushActive: boolean;
  readonly handleReliefBrushPick: (
    pt: { readonly x: number; readonly y: number; readonly z: number },
    pressure?: number,
  ) => boolean;
} {
  const { host, bridge, s, onExitToParts } = deps;
  const ctx = useSolidsBaseContext(deps);
  const effectiveSketchId = ctx.b.sketchId ?? ctx.closedSketches[0]?.id ?? null;
  const effectiveMountRefId = ctx.b.mountRefId ?? ctx.mountRefs[0]?.id ?? null;
  const bridgeStartObj = ctx.bridgePoints.find((p) => p.key === ctx.j.bridgeStartKey) ?? null;
  const bridgeEndObj = ctx.bridgePoints.find((p) => p.key === ctx.j.bridgeEndKey) ?? null;
  const mountRefObj = ctx.mountRefs.find((r) => r.id === effectiveMountRefId) ?? null;
  const p1 = useScanSolidsP1Actions({
    host,
    bridge,
    s,
    tab: ctx.tab,
    effectiveSketchId,
    targetSolidId: ctx.b.targetSolidId,
  });
  useSolidsOverlaySync(
    bridge,
    s,
    ctx.tab,
    ctx.b.buildKind,
    ctx.j.joinKind,
    bridgeStartObj,
    bridgeEndObj,
    mountRefObj,
    ctx.hybrid.route,
    ctx.hybrid.clearanceMm,
    p1.reliefPins,
    p1.patternGhosts,
  );
  const onApplyBase = useSolidsApplyCallback({
    host,
    bridge,
    scanId: s.activeScan?.id ?? null,
    tab: ctx.tab,
    closedSketches: ctx.closedSketches,
    effectiveSketchId,
    mountRefObj,
    bridgeStartObj,
    bridgeEndObj,
    onExitToParts,
    b: ctx.b,
    j: ctx.j,
    setLastStatus: ctx.setLastStatus,
    setLastError: ctx.setLastError,
  });
  const onApply = useMergedApplyCallback(ctx, onApplyBase, p1.applyP1Action);
  const solidsProps = buildMergedSolidsProps(
    ctx,
    p1,
    effectiveSketchId,
    effectiveMountRefId,
    onApply,
    bridge,
    s,
    onExitToParts,
  );
  return {
    solidsProps,
    hybridBooleanProps: ctx.hybrid.hybridBooleanProps,
    hybridBodyCount: ctx.hybrid.hybridBodyCount,
    reliefBrushActive: p1.reliefBrushActive,
    handleReliefBrushPick: p1.handleReliefBrushPick,
  };
}
