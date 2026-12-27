import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import type { FeatureHostContext, NodeId, SketchNode, Vec3, Vec3Mm } from '@3da/core';
import {
  buildSelfIntPins,
  buildSurfaceChromeProps,
  planeSpecFromAxis,
  read3DSketchPointsFromDoc,
} from './scanSurfaceActionsHelpers';
import type {
  ScanSurfaceChromeProps,
  ScanSurfaceKeepSide,
  ScanSurfaceOverlayPin,
  ScanSurfaceRecord,
  ScanSurfaceTab,
  ScanSurfaceTrimMode,
  ScanSurfaceTrimPlaneAxis,
  ScanThickenDirection,
} from './scanSurfaceTypes';
import type {
  ScanSessionBridge,
  ScanSessionUiState,
  ScanWorkerRunnerSlice,
} from './scanSessionBridge';
import { buildSketch3dProps, useSketch3dHandlers } from './useScanSketch3dActions';

export type ScanSurfaceOverlayPayload = {
  readonly active: boolean;
  readonly pickingActive: boolean;
  readonly curvePoints3D: readonly Vec3Mm[];
  readonly curveClosed: boolean;
  readonly boundaryLoops3D: readonly (readonly Vec3Mm[])[];
  readonly pins: readonly ScanSurfaceOverlayPin[];
  readonly statusBadge: {
    readonly positionMm: Vec3Mm;
    readonly label: string;
    readonly pass: boolean;
  } | null;
  readonly onPickRay?: ((origin: Vec3, dir: Vec3) => void) | undefined;
};

type SetSurfaces = Dispatch<SetStateAction<readonly ScanSurfaceRecord[]>>;

function useFitTabState() {
  const [sourceMode, setSourceMode] = useState<'selection' | 'sketch3d' | 'full'>('full');
  const [sourceSketch3dId, setSourceSketch3dId] = useState<NodeId | null>(null);
  const [smoothness, setSmoothness] = useState(35);
  const [autoFit, setAutoFit] = useState(true);
  const [targetTolMm, setTargetTolMm] = useState(0.1);
  const [extensionPct, setExtensionPct] = useState(10);
  const [lastFitMetrics, setLastFitMetrics] =
    useState<ScanSurfaceChromeProps['lastFitMetrics']>(null);
  return {
    sourceMode,
    setSourceMode,
    sourceSketch3dId,
    setSourceSketch3dId,
    smoothness,
    setSmoothness,
    autoFit,
    setAutoFit,
    targetTolMm,
    setTargetTolMm,
    extensionPct,
    setExtensionPct,
    lastFitMetrics,
    setLastFitMetrics,
  };
}

function useTrimThickenTabState() {
  const [trimMode, setTrimMode] = useState<ScanSurfaceTrimMode>('sketch-loop');
  const [trimSketch3dId, setTrimSketch3dId] = useState<NodeId | null>(null);
  const [trimPlaneAxis, setTrimPlaneAxis] = useState<ScanSurfaceTrimPlaneAxis>('XY');
  const [trimPlaneOffsetMm, setTrimPlaneOffsetMm] = useState(0);
  const [keepSide, setKeepSide] = useState<ScanSurfaceKeepSide>('inside');
  const [smoothBoundaryIters, setSmoothBoundaryIters] = useState(2);
  const [offsetMm, setOffsetMm] = useState(0.2);
  const [thicknessMm, setThicknessMm] = useState(1.8);
  const [direction, setDirection] = useState<ScanThickenDirection>('outside');
  const [smoothOffsetIters, setSmoothOffsetIters] = useState(1);
  const [lastTrimInfo, setLastTrimInfo] = useState<ScanSurfaceChromeProps['lastTrimInfo']>(null);
  const [lastThickenInfo, setLastThickenInfo] =
    useState<ScanSurfaceChromeProps['lastThickenInfo']>(null);
  const [boundaryLoops, setBoundaryLoops] = useState<readonly (readonly Vec3Mm[])[]>([]);
  const [selfIntPins, setSelfIntPins] = useState<readonly ScanSurfaceOverlayPin[]>([]);
  return {
    trimMode,
    setTrimMode,
    trimSketch3dId,
    setTrimSketch3dId,
    trimPlaneAxis,
    setTrimPlaneAxis,
    trimPlaneOffsetMm,
    setTrimPlaneOffsetMm,
    keepSide,
    setKeepSide,
    smoothBoundaryIters,
    setSmoothBoundaryIters,
    offsetMm,
    setOffsetMm,
    thicknessMm,
    setThicknessMm,
    direction,
    setDirection,
    smoothOffsetIters,
    setSmoothOffsetIters,
    lastTrimInfo,
    setLastTrimInfo,
    lastThickenInfo,
    setLastThickenInfo,
    boundaryLoops,
    setBoundaryLoops,
    selfIntPins,
    setSelfIntPins,
  };
}

type FitState = ReturnType<typeof useFitTabState>;
type TrimThickenState = ReturnType<typeof useTrimThickenTabState>;

function useFitRunner(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  runWorkerJob: ScanWorkerRunnerSlice['runWorkerJob'],
  selectionTriangles: readonly number[],
  fit: FitState,
  surfaces: readonly ScanSurfaceRecord[],
  setSurfaces: SetSurfaces,
  setSelectedSurfaceId: (id: string | null) => void,
  sketch3dChoices: readonly { readonly id: NodeId; readonly name: string }[],
) {
  return useCallback(
    async (commit: boolean) => {
      const scan = s.activeScan;
      const rec = scan ? bridge.getScanRecord(scan) : undefined;
      if (!scan || !rec?.cloud.mesh) {
        host.toast.show('Reconstruct surface mesh first.', 'warn');
        return;
      }
      const loop3D =
        fit.sourceMode === 'sketch3d'
          ? read3DSketchPointsFromDoc(host, fit.sourceSketch3dId ?? sketch3dChoices[0]?.id ?? null)
          : undefined;
      const res = await runWorkerJob(`fitSurface:${scan.id}`, {
        op: 'fitSurface',
        fitInput: {
          mesh: rec.cloud.mesh,
          transform: scan.transform,
          triangleIndices: fit.sourceMode === 'selection' ? selectionTriangles : undefined,
          boundaryLoop3D: loop3D && loop3D.length >= 3 ? loop3D : undefined,
          smoothness: fit.smoothness,
          autoFit: fit.autoFit,
          targetTolMm: fit.targetTolMm,
          extensionPct: fit.extensionPct,
        },
      });
      if (res?.op !== 'fitSurface') return;
      const f = res.fitted;
      fit.setLastFitMetrics({
        gridU: f.grid.gridU,
        gridV: f.grid.gridV,
        rmsMm: f.rmsMm,
        p95Mm: f.p95Mm,
        maxMm: f.maxMm,
        withinTolPct: f.withinTolPct,
        triangleCount: f.triangleCount,
      });
      if (!commit) return;
      const surfId = host.document.nextId();
      const name = `Surface Patch ${String(surfaces.length + 1)}`;
      const bodyId = bridge.commitSurfaceMeshBody
        ? await bridge.commitSurfaceMeshBody(name, f.mesh)
        : null;
      setSurfaces((cur) => [
        ...cur,
        { id: surfId, name, bodyId, fitted: f, sourceScanId: scan.id },
      ]);
      setSelectedSurfaceId(surfId);
      host.toast.show(`Created ${name} (P95 ${f.p95Mm.toFixed(2)} mm)`);
    },
    [
      bridge,
      fit,
      host,
      runWorkerJob,
      s.activeScan,
      selectionTriangles,
      setSelectedSurfaceId,
      setSurfaces,
      sketch3dChoices,
      surfaces.length,
    ],
  );
}

function useTrimRunner(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  runWorkerJob: ScanWorkerRunnerSlice['runWorkerJob'],
  tt: TrimThickenState,
  activeSurface: ScanSurfaceRecord | null,
  setSurfaces: SetSurfaces,
  sketch3dChoices: readonly { readonly id: NodeId; readonly name: string }[],
) {
  return useCallback(async () => {
    if (!activeSurface) return;
    const plane = planeSpecFromAxis(tt.trimPlaneAxis, tt.trimPlaneOffsetMm);
    const loop3D =
      tt.trimMode === 'sketch-loop'
        ? read3DSketchPointsFromDoc(host, tt.trimSketch3dId ?? sketch3dChoices[0]?.id ?? null)
        : undefined;
    const res = await runWorkerJob(`trimSurface:${activeSurface.id}`, {
      op: 'trimSurface',
      surface: activeSurface.fitted,
      mode: tt.trimMode,
      loop3D,
      planeOrigin: plane.origin,
      planeNormal: plane.normal,
      keepSide: tt.keepSide,
      smoothBoundaryIters: tt.smoothBoundaryIters,
    });
    if (res?.op !== 'trimSurface') return;
    const t = res.trimmed;
    tt.setLastTrimInfo({
      triangleCount: t.triangleCount,
      selfIntersecting: t.selfIntersecting,
      warning: t.warning,
    });
    tt.setBoundaryLoops(t.boundaryLoops3D);
    if (t.selfIntersecting || t.warning) {
      host.toast.show(t.warning ?? 'Trim failed.', 'warn');
      return;
    }
    const nextFitted = {
      ...activeSurface.fitted,
      mesh: t.mesh,
      uvs: t.uvs,
      triangleCount: t.triangleCount,
    };
    const nextBodyId = bridge.commitSurfaceMeshBody
      ? await bridge.commitSurfaceMeshBody(activeSurface.name, t.mesh, activeSurface.bodyId)
      : activeSurface.bodyId;
    setSurfaces((cur) =>
      cur.map((x) =>
        x.id === activeSurface.id ? { ...x, fitted: nextFitted, bodyId: nextBodyId } : x,
      ),
    );
    host.toast.show(`Trimmed ${activeSurface.name} (${String(t.triangleCount)} tris)`);
  }, [activeSurface, bridge, host, runWorkerJob, setSurfaces, sketch3dChoices, tt]);
}

function useThickenRunner(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  runWorkerJob: ScanWorkerRunnerSlice['runWorkerJob'],
  tt: TrimThickenState,
  activeSurface: ScanSurfaceRecord | null,
) {
  return useCallback(
    async (commit: boolean) => {
      if (!activeSurface) return;
      const res = await runWorkerJob(`thickenSurface:${activeSurface.id}`, {
        op: 'thickenSurface',
        mesh: activeSurface.fitted.mesh,
        options: {
          offsetMm: tt.offsetMm,
          thicknessMm: tt.thicknessMm,
          direction: tt.direction,
          smoothOffsetIters: tt.smoothOffsetIters,
        },
      });
      if (res?.op !== 'thickenSurface') return;
      const th = res.thickened;
      tt.setLastThickenInfo({
        watertight: th.watertight,
        boundaryEdgeCount: th.boundaryEdgeCount,
        nonManifoldEdgeCount: th.nonManifoldEdgeCount,
        invertedCount: th.invertedTriangleIndices.length,
        volumeMm3: th.volumeMm3,
        minThicknessMm: th.minThicknessMm,
        warning: th.warning,
      });
      tt.setSelfIntPins(buildSelfIntPins(activeSurface.fitted.mesh, th.invertedTriangleIndices));
      if (!commit) return;
      const solidName = `${activeSurface.name} Solid`;
      if (bridge.commitSurfaceMeshBody) await bridge.commitSurfaceMeshBody(solidName, th.mesh);
      host.toast.show(
        th.watertight
          ? `Created watertight ${solidName} (${th.volumeMm3.toFixed(0)} mm³)`
          : `Created ${solidName} (open edges: ${String(th.boundaryEdgeCount)})`,
        th.watertight ? undefined : 'warn',
      );
    },
    [activeSurface, bridge, host, runWorkerJob, tt],
  );
}

function useSurfaceOverlaySync(
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  sk: ReturnType<typeof useSketch3dHandlers>,
  tt: TrimThickenState,
) {
  useEffect(() => {
    const active = s.active && (s.activeTool === 'sketch-3d' || s.activeTool === 'surface');
    if (!active) {
      bridge.setSurfaceOverlay?.(null);
      return;
    }
    const isSketch = s.activeTool === 'sketch-3d';
    const pins: readonly ScanSurfaceOverlayPin[] = isSketch
      ? sk.points.map((p, idx) => ({
          id: p.id,
          positionMm: p.point,
          label: `P${String(idx + 1)}`,
          kind: 'sketch3d-pt',
          pass: p.pass,
        }))
      : tt.selfIntPins;
    const firstPt = sk.points[0]?.point;
    bridge.setSurfaceOverlay?.({
      active: true,
      pickingActive: isSketch,
      curvePoints3D: isSketch ? sk.curvePts : [],
      curveClosed: sk.closed,
      boundaryLoops3D: isSketch ? [] : tt.boundaryLoops,
      pins,
      statusBadge:
        isSketch && firstPt
          ? {
              positionMm: firstPt,
              label: `Max ${sk.metrics.maxDistMm.toFixed(2)} mm`,
              pass: sk.metrics.withinTolPct >= 95,
            }
          : null,
      onPickRay: isSketch ? sk.onPickRay : undefined,
    });
  }, [
    bridge,
    s.active,
    s.activeTool,
    sk.closed,
    sk.curvePts,
    sk.metrics,
    sk.onPickRay,
    sk.points,
    tt.boundaryLoops,
    tt.selfIntPins,
  ]);
}

function mapSurfaceFields(args: {
  readonly tab: ScanSurfaceTab;
  readonly setTab: (t: ScanSurfaceTab) => void;
  readonly surfaces: readonly ScanSurfaceRecord[];
  readonly setSelectedSurfaceId: (id: string | null) => void;
  readonly fit: FitState;
  readonly tt: TrimThickenState;
  readonly runFit: (commit: boolean) => Promise<void>;
  readonly runTrim: () => Promise<void>;
  readonly runThicken: (commit: boolean) => Promise<void>;
}) {
  const { tab, setTab, surfaces, setSelectedSurfaceId, fit, tt, runFit, runTrim, runThicken } =
    args;
  return {
    tab,
    surfaceChoices: surfaces.map((x) => ({ id: x.id, name: x.name })),
    sourceMode: fit.sourceMode,
    sourceSketch3dId: fit.sourceSketch3dId,
    smoothness: fit.smoothness,
    autoFit: fit.autoFit,
    targetTolMm: fit.targetTolMm,
    extensionPct: fit.extensionPct,
    trimMode: tt.trimMode,
    trimSketch3dId: tt.trimSketch3dId,
    trimPlaneAxis: tt.trimPlaneAxis,
    trimPlaneOffsetMm: tt.trimPlaneOffsetMm,
    keepSide: tt.keepSide,
    smoothBoundaryIters: tt.smoothBoundaryIters,
    offsetMm: tt.offsetMm,
    thicknessMm: tt.thicknessMm,
    direction: tt.direction,
    smoothOffsetIters: tt.smoothOffsetIters,
    lastFitMetrics: fit.lastFitMetrics,
    lastTrimInfo: tt.lastTrimInfo,
    lastThickenInfo: tt.lastThickenInfo,
    onChangeTab: setTab,
    onSelectSurface: setSelectedSurfaceId,
    onChangeSourceMode: fit.setSourceMode,
    onChangeSourceSketch3d: fit.setSourceSketch3dId,
    onChangeSmoothness: fit.setSmoothness,
    onChangeAutoFit: fit.setAutoFit,
    onChangeTargetTol: fit.setTargetTolMm,
    onChangeExtensionPct: fit.setExtensionPct,
    onPreviewFit: () => {
      void runFit(false);
    },
    onCreateSurface: () => {
      void runFit(true);
    },
    onChangeTrimMode: tt.setTrimMode,
    onChangeTrimSketch3d: tt.setTrimSketch3dId,
    onChangeTrimPlaneAxis: tt.setTrimPlaneAxis,
    onChangeTrimPlaneOffset: tt.setTrimPlaneOffsetMm,
    onChangeKeepSide: tt.setKeepSide,
    onChangeSmoothBoundaryIters: tt.setSmoothBoundaryIters,
    onApplyTrim: () => {
      void runTrim();
    },
    onChangeOffsetMm: tt.setOffsetMm,
    onChangeThicknessMm: tt.setThicknessMm,
    onChangeDirection: tt.setDirection,
    onFlipDirection: () => {
      tt.setDirection((d) => (d === 'outside' ? 'inside' : d === 'inside' ? 'both' : 'outside'));
    },
    onChangeSmoothOffsetIters: tt.setSmoothOffsetIters,
    onPreviewThicken: () => {
      void runThicken(false);
    },
    onCreateSolid: () => {
      void runThicken(true);
    },
  };
}

/** Manages Scan Mode Phase 3 (F4.1, F4.2, F4.3, F5.2) state, worker calls, and overlay sync. */
export function useScanSurfaceActions(deps: {
  readonly host: FeatureHostContext;
  readonly bridge: ScanSessionBridge;
  readonly s: ScanSessionUiState;
  readonly runWorkerJob: ScanWorkerRunnerSlice['runWorkerJob'];
  readonly busy: boolean;
  readonly selectionTriangles: readonly number[];
  readonly onExitToParts: () => void;
}) {
  const { host, bridge, s, runWorkerJob, busy, selectionTriangles, onExitToParts } = deps;
  const sk = useSketch3dHandlers(host, bridge, s, onExitToParts);
  const [tab, setTab] = useState<ScanSurfaceTab>('fit');
  const [surfaces, setSurfaces] = useState<readonly ScanSurfaceRecord[]>([]);
  const [selectedSurfaceId, setSelectedSurfaceId] = useState<string | null>(null);
  const fit = useFitTabState();
  const tt = useTrimThickenTabState();
  const sketch3dChoices = useMemo(
    () =>
      Object.values(host.document.getDocument().nodes)
        .filter((n): n is SketchNode => n.kind === 'sketch' && n.space === '3d')
        .map((n) => ({ id: n.id, name: n.name })),
    [host.document],
  );
  const activeSurface = useMemo(
    () => surfaces.find((x) => x.id === selectedSurfaceId) ?? surfaces[surfaces.length - 1] ?? null,
    [selectedSurfaceId, surfaces],
  );
  const runFit = useFitRunner(
    host,
    bridge,
    s,
    runWorkerJob,
    selectionTriangles,
    fit,
    surfaces,
    setSurfaces,
    setSelectedSurfaceId,
    sketch3dChoices,
  );
  const runTrim = useTrimRunner(
    host,
    bridge,
    runWorkerJob,
    tt,
    activeSurface,
    setSurfaces,
    sketch3dChoices,
  );
  const runThicken = useThickenRunner(host, bridge, runWorkerJob, tt, activeSurface);
  useSurfaceOverlaySync(bridge, s, sk, tt);
  const fields = mapSurfaceFields({
    tab,
    setTab,
    surfaces,
    setSelectedSurfaceId,
    fit,
    tt,
    runFit,
    runTrim,
    runThicken,
  });
  return {
    sketch3dProps: buildSketch3dProps(s, bridge, sk),
    surfaceProps: buildSurfaceChromeProps({
      s,
      bridge,
      busy,
      selectionCount: selectionTriangles.length,
      sketch3dChoices,
      activeSurface,
      onExitToParts,
      fields,
    }),
  };
}
