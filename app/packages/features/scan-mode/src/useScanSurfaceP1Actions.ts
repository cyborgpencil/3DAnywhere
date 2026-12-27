import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import type { FeatureHostContext, NodeId, Vec3Mm } from '@3da/core';
import {
  runAutoSurfaceFit,
  type AutoSurfaceDensity,
  type AutoSurfaceResult,
} from './scanAutoSurface';
import {
  evaluateCatmullClarkSurface,
  extrudeQuadEdge,
  seedQuadPatchOnScan,
  toggleQuadEdgeCrease,
  type QuadControlCage,
  type QuadSurfaceEvalResult,
  type QuadSymmetryAxis,
} from './scanQuadFreeform';
import { buildScanMeshBvh } from './scanSketch3dSnap';
import { read3DSketchPointsFromDoc } from './scanSurfaceActionsHelpers';
import {
  blendTwoSurfaces,
  extendSurfaceEdge,
  fillBoundaryCurveLoop,
  type SurfaceContinuity,
  type SurfaceExtendEdge,
} from './scanSurfaceOps';
import type {
  Scan3DSnapMode,
  ScanSurfaceOpsMode,
  ScanSurfaceOverlayPin,
  ScanSurfaceP1ChromeProps,
  ScanSurfaceRecord,
  ScanSurfaceTab,
} from './scanSurfaceTypes';
import type { ScanSessionBridge, ScanSessionUiState } from './scanSessionBridge';

type SetSurfaces = Dispatch<SetStateAction<readonly ScanSurfaceRecord[]>>;

function fallbackRingLoop(radius = 6, segs = 16): Vec3Mm[] {
  return Array.from({ length: segs }, (_, i) => {
    const a = (i / segs) * Math.PI * 2;
    return { x: 28 + Math.cos(a) * radius, y: Math.sin(a) * radius, z: 0 };
  });
}

async function commitQuadMeshHelper(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  scanId: NodeId,
  quadEval: QuadSurfaceEvalResult,
  surfacesCount: number,
  setSurfaces: SetSurfaces,
  setSelectedSurfaceId: (id: string | null) => void,
): Promise<void> {
  if (!bridge.commitSurfaceMeshBody) return;
  const name = `Quad Surface ${String(surfacesCount + 1)}`;
  const bodyId = await bridge.commitSurfaceMeshBody(name, quadEval.mesh);
  const surfId = host.document.nextId();
  const grid = {
    gridU: 4,
    gridV: 4,
    originMm: { x: 0, y: 0, z: 0 },
    uAxis: { x: 1, y: 0, z: 0 },
    vAxis: { x: 0, y: 1, z: 0 },
    wAxis: { x: 0, y: 0, z: 1 },
    uMin: -10,
    uMax: 10,
    vMin: -10,
    vMax: 10,
    controlW: new Array<number>(16).fill(0),
  };
  const rec: ScanSurfaceRecord = {
    id: surfId,
    name,
    bodyId,
    sourceScanId: scanId,
    fitted: {
      mesh: quadEval.mesh,
      uvs: new Float32Array(0),
      grid,
      rmsMm: quadEval.rmsMm,
      p95Mm: quadEval.p95Mm,
      maxMm: quadEval.maxMm,
      withinTolPct: quadEval.withinTolPct,
      triangleCount: quadEval.triangleCount,
    },
  };
  setSurfaces((cur) => [...cur, rec]);
  setSelectedSurfaceId(surfId);
  host.toast.show(`Committed ${name} (${String(quadEval.quadCount)} quads)`);
}

function useQuadStateAndHandlers(args: {
  readonly host: FeatureHostContext;
  readonly bridge: ScanSessionBridge;
  readonly s: ScanSessionUiState;
  readonly setSurfaces: SetSurfaces;
  readonly setSelectedSurfaceId: (id: string | null) => void;
  readonly surfacesCount: number;
}) {
  const { host, bridge, s, setSurfaces, setSelectedSurfaceId, surfacesCount } = args;
  const [quadCage, setQuadCage] = useState<QuadControlCage | null>(null);
  const [quadSnapMode, setQuadSnapMode] = useState<Scan3DSnapMode>('closest');
  const [quadSymmetry, setQuadSymmetry] = useState<QuadSymmetryAxis>('none');
  const [quadSubdiv, setQuadSubdiv] = useState<1 | 2 | 3>(2);
  const [quadExtrudeMm, setQuadExtrudeMm] = useState(6);
  const [quadEval, setQuadEval] = useState<QuadSurfaceEvalResult | null>(null);

  const recompute = useCallback(
    (next: QuadControlCage) => {
      const scan = s.activeScan;
      const rec = scan ? bridge.getScanRecord(scan) : undefined;
      setQuadCage(next);
      setQuadEval(evaluateCatmullClarkSurface(next, rec?.cloud.mesh, scan?.transform));
    },
    [bridge, s.activeScan],
  );
  const onSeedQuad = useCallback(() => {
    const scan = s.activeScan;
    const rec = scan ? bridge.getScanRecord(scan) : undefined;
    if (!scan || !rec?.cloud.mesh) return;
    const seeded = seedQuadPatchOnScan(rec.cloud.mesh, scan.transform, quadSnapMode);
    recompute({ ...seeded, symmetryAxis: quadSymmetry, subdivLevels: quadSubdiv });
    host.toast.show('Seeded 4-point quad patch on scan');
  }, [bridge, host.toast, quadSnapMode, quadSubdiv, quadSymmetry, recompute, s.activeScan]);
  const onExtrudeQuadEdge = useCallback(() => {
    if (!quadCage) return;
    const scan = s.activeScan;
    const rec = scan ? bridge.getScanRecord(scan) : undefined;
    const bvh = rec?.cloud.mesh ? buildScanMeshBvh(rec.cloud.mesh, scan?.transform) : undefined;
    recompute(extrudeQuadEdge(quadCage, 0, quadExtrudeMm, bvh, quadSnapMode));
  }, [bridge, quadCage, quadExtrudeMm, quadSnapMode, recompute, s.activeScan]);
  const onToggleQuadCrease = useCallback(() => {
    if (quadCage) recompute(toggleQuadEdgeCrease(quadCage, 0));
  }, [quadCage, recompute]);
  const onCommitQuadSurface = useCallback(() => {
    if (quadEval && s.activeScan) {
      void commitQuadMeshHelper(
        host,
        bridge,
        s.activeScan.id,
        quadEval,
        surfacesCount,
        setSurfaces,
        setSelectedSurfaceId,
      );
    }
  }, [bridge, host, quadEval, s.activeScan, setSelectedSurfaceId, setSurfaces, surfacesCount]);

  return {
    quadCage,
    quadSnapMode,
    setQuadSnapMode,
    quadSymmetry,
    setQuadSymmetry: (ax: QuadSymmetryAxis) => {
      setQuadSymmetry(ax);
      if (quadCage) recompute({ ...quadCage, symmetryAxis: ax });
    },
    quadSubdiv,
    setQuadSubdiv: (lv: 1 | 2 | 3) => {
      setQuadSubdiv(lv);
      if (quadCage) recompute({ ...quadCage, subdivLevels: lv });
    },
    quadExtrudeMm,
    setQuadExtrudeMm,
    quadEval,
    recompute,
    onSeedQuad,
    onExtrudeQuadEdge,
    onToggleQuadCrease,
    onCommitQuadSurface,
  };
}

function useAutoStateAndHandlers(args: {
  readonly host: FeatureHostContext;
  readonly bridge: ScanSessionBridge;
  readonly s: ScanSessionUiState;
  readonly selectionTriangles: readonly number[];
  readonly surfacesCount: number;
  readonly setSurfaces: SetSurfaces;
  readonly setSelectedSurfaceId: (id: string | null) => void;
  readonly setTab: (t: ScanSurfaceTab) => void;
  readonly loadQuadCage: (cage: QuadControlCage) => void;
}) {
  const [autoDensity, setAutoDensity] = useState<AutoSurfaceDensity>('medium');
  const [autoUseSelection, setAutoUseSelection] = useState(false);
  const [autoTargetTolMm, setAutoTargetTolMm] = useState(0.15);
  const [autoResult, setAutoResult] = useState<AutoSurfaceResult | null>(null);

  const runAuto = useCallback(
    async (commit: boolean) => {
      const scan = args.s.activeScan;
      const rec = scan ? args.bridge.getScanRecord(scan) : undefined;
      if (!scan || !rec?.cloud.mesh) {
        args.host.toast.show('Reconstruct surface mesh first.', 'warn');
        return;
      }
      const res = runAutoSurfaceFit({
        mesh: rec.cloud.mesh,
        transform: scan.transform,
        triangleIndices:
          autoUseSelection && args.selectionTriangles.length > 0
            ? args.selectionTriangles
            : undefined,
        density: autoDensity,
        targetTolMm: autoTargetTolMm,
      });
      setAutoResult(res);
      if (!commit) return;
      const name = `Auto Surface ${String(args.surfacesCount + 1)}`;
      const bodyId = args.bridge.commitSurfaceMeshBody
        ? await args.bridge.commitSurfaceMeshBody(name, res.fitted.mesh)
        : null;
      const surfId = args.host.document.nextId();
      args.setSurfaces((cur) => [
        ...cur,
        { id: surfId, name, bodyId, fitted: res.fitted, sourceScanId: scan.id },
      ]);
      args.setSelectedSurfaceId(surfId);
      args.host.toast.show(`Accepted ${name} (P95 ${res.p95Mm.toFixed(2)} mm)`);
    },
    [args, autoDensity, autoTargetTolMm, autoUseSelection],
  );
  const onEditAutoInQuad = useCallback(() => {
    if (!autoResult) return;
    args.loadQuadCage(autoResult.editableCage);
    args.setTab('quad');
  }, [args, autoResult]);

  return {
    autoDensity,
    setAutoDensity,
    autoUseSelection,
    setAutoUseSelection,
    autoTargetTolMm,
    setAutoTargetTolMm,
    autoResult,
    runAuto,
    onEditAutoInQuad,
  };
}

async function applySurfaceOpHelper(args: {
  readonly host: FeatureHostContext;
  readonly bridge: ScanSessionBridge;
  readonly surfaces: readonly ScanSurfaceRecord[];
  readonly activeSurface: ScanSurfaceRecord | null;
  readonly setSurfaces: SetSurfaces;
  readonly sketch3dChoices: readonly { readonly id: NodeId; readonly name: string }[];
  readonly opsMode: ScanSurfaceOpsMode;
  readonly opsContinuity: SurfaceContinuity;
  readonly opsFillSketchId: NodeId | null;
  readonly opsExtendEdge: SurfaceExtendEdge;
  readonly opsExtendMm: number;
  readonly opsBlendTargetId: string | null;
  readonly opsBlendBulge: number;
  readonly setOpsStatus: (s: string) => void;
  readonly setOpsLoops: (l: readonly (readonly Vec3Mm[])[]) => void;
}): Promise<void> {
  if (args.opsMode === 'fill') {
    const skId = args.opsFillSketchId ?? args.sketch3dChoices[0]?.id ?? null;
    const pts = read3DSketchPointsFromDoc(args.host, skId);
    const res = fillBoundaryCurveLoop(
      pts.length >= 3 ? pts : fallbackRingLoop(),
      args.opsContinuity,
    );
    args.setOpsLoops(res.boundaryLoops3D);
    args.setOpsStatus(
      `Filled ${res.achievedContinuity} · err ${res.boundaryErrorMm.toFixed(2)} mm · ${res.maxAngleDeg.toFixed(1)}°`,
    );
    if (args.bridge.commitSurfaceMeshBody) {
      await args.bridge.commitSurfaceMeshBody(
        `Fill Patch ${String(args.surfaces.length + 1)}`,
        res.mesh,
      );
    }
    args.host.toast.show(`Filled closed loop (${res.achievedContinuity})`);
    return;
  }
  if (args.opsMode === 'extend' && args.activeSurface) {
    const res = extendSurfaceEdge(
      args.activeSurface.fitted,
      args.opsExtendEdge,
      args.opsExtendMm,
      args.opsContinuity,
    );
    const nextBodyId = args.bridge.commitSurfaceMeshBody
      ? await args.bridge.commitSurfaceMeshBody(
          args.activeSurface.name,
          res.fitted.mesh,
          args.activeSurface.bodyId,
        )
      : args.activeSurface.bodyId;
    args.setSurfaces((cur) =>
      cur.map((x) =>
        x.id === args.activeSurface?.id ? { ...x, fitted: res.fitted, bodyId: nextBodyId } : x,
      ),
    );
    args.setOpsStatus(
      `Extended ${res.achievedContinuity} · +${res.distanceMm.toFixed(1)} mm · ${String(res.fitted.triangleCount)} tris`,
    );
    args.host.toast.show(`Extended ${args.activeSurface.name} (${res.achievedContinuity})`);
    return;
  }
  const surfA = args.activeSurface ?? args.surfaces[0];
  const surfB =
    args.surfaces.find((x) => x.id === args.opsBlendTargetId && x.id !== surfA?.id) ??
    args.surfaces.find((x) => x.id !== surfA?.id);
  if (!surfA || !surfB) return;
  const res = blendTwoSurfaces(surfA.fitted, surfB.fitted, args.opsContinuity, args.opsBlendBulge);
  args.setOpsLoops(res.boundaryLoops3D);
  args.setOpsStatus(
    `Blend ${res.achievedContinuity} · gap ${res.gapMm.toFixed(2)} mm · ${res.maxTangentAngleDeg.toFixed(1)}°`,
  );
  if (args.bridge.commitSurfaceMeshBody) {
    await args.bridge.commitSurfaceMeshBody(`Blend ${String(args.surfaces.length + 1)}`, res.mesh);
  }
  args.host.toast.show(`Created ${res.achievedContinuity} blend surface`);
}

function useOpsStateAndHandlers(args: {
  readonly host: FeatureHostContext;
  readonly bridge: ScanSessionBridge;
  readonly surfaces: readonly ScanSurfaceRecord[];
  readonly activeSurface: ScanSurfaceRecord | null;
  readonly setSurfaces: SetSurfaces;
  readonly sketch3dChoices: readonly { readonly id: NodeId; readonly name: string }[];
}) {
  const [opsMode, setOpsMode] = useState<ScanSurfaceOpsMode>('extend');
  const [opsContinuity, setOpsContinuity] = useState<SurfaceContinuity>('G2');
  const [opsFillSketchId, setOpsFillSketchId] = useState<NodeId | null>(null);
  const [opsExtendEdge, setOpsExtendEdge] = useState<SurfaceExtendEdge>('all');
  const [opsExtendMm, setOpsExtendMm] = useState(4);
  const [opsBlendTargetId, setOpsBlendTargetId] = useState<string | null>(null);
  const [opsBlendBulge, setOpsBlendBulge] = useState(0.5);
  const [opsStatus, setOpsStatus] = useState<string | null>(null);
  const [opsLoops, setOpsLoops] = useState<readonly (readonly Vec3Mm[])[]>([]);

  const applyOp = useCallback(() => {
    void applySurfaceOpHelper({
      ...args,
      opsMode,
      opsContinuity,
      opsFillSketchId,
      opsExtendEdge,
      opsExtendMm,
      opsBlendTargetId,
      opsBlendBulge,
      setOpsStatus,
      setOpsLoops,
    });
  }, [
    args,
    opsBlendBulge,
    opsBlendTargetId,
    opsContinuity,
    opsExtendEdge,
    opsExtendMm,
    opsFillSketchId,
    opsMode,
  ]);

  return {
    opsMode,
    setOpsMode,
    opsContinuity,
    setOpsContinuity,
    opsFillSketchId,
    setOpsFillSketchId,
    opsExtendEdge,
    setOpsExtendEdge,
    opsExtendMm,
    setOpsExtendMm,
    opsBlendTargetId,
    setOpsBlendTargetId,
    opsBlendBulge,
    setOpsBlendBulge,
    opsStatus,
    opsLoops,
    applyOp,
  };
}

function buildP1Props(
  quad: ReturnType<typeof useQuadStateAndHandlers>,
  auto: ReturnType<typeof useAutoStateAndHandlers>,
  ops: ReturnType<typeof useOpsStateAndHandlers>,
): ScanSurfaceP1ChromeProps {
  return {
    quadSnapMode: quad.quadSnapMode,
    quadSymmetry: quad.quadSymmetry,
    quadSubdiv: quad.quadSubdiv,
    quadExtrudeMm: quad.quadExtrudeMm,
    quadCageSummary: quad.quadCage
      ? {
          vertexCount: quad.quadCage.vertices.length,
          faceCount: quad.quadCage.faces.length,
          creaseCount: quad.quadCage.edges.filter((e) => e.crease).length,
        }
      : null,
    quadEval: quad.quadEval,
    onChangeQuadSnapMode: quad.setQuadSnapMode,
    onChangeQuadSymmetry: quad.setQuadSymmetry,
    onChangeQuadSubdiv: quad.setQuadSubdiv,
    onChangeQuadExtrudeMm: quad.setQuadExtrudeMm,
    onSeedQuad: quad.onSeedQuad,
    onExtrudeQuadEdge: quad.onExtrudeQuadEdge,
    onToggleQuadCrease: quad.onToggleQuadCrease,
    onCommitQuadSurface: quad.onCommitQuadSurface,
    autoDensity: auto.autoDensity,
    autoUseSelection: auto.autoUseSelection,
    autoTargetTolMm: auto.autoTargetTolMm,
    autoResult: auto.autoResult,
    onChangeAutoDensity: auto.setAutoDensity,
    onChangeAutoUseSelection: auto.setAutoUseSelection,
    onChangeAutoTargetTolMm: auto.setAutoTargetTolMm,
    onPreviewAutoSurface: () => {
      void auto.runAuto(false);
    },
    onAcceptAutoSurface: () => {
      void auto.runAuto(true);
    },
    onEditAutoInQuad: auto.onEditAutoInQuad,
    opsMode: ops.opsMode,
    opsContinuity: ops.opsContinuity,
    opsFillSketchId: ops.opsFillSketchId,
    opsExtendEdge: ops.opsExtendEdge,
    opsExtendMm: ops.opsExtendMm,
    opsBlendTargetId: ops.opsBlendTargetId,
    opsBlendBulge: ops.opsBlendBulge,
    opsStatus: ops.opsStatus,
    onChangeOpsMode: ops.setOpsMode,
    onChangeOpsContinuity: ops.setOpsContinuity,
    onChangeOpsFillSketchId: ops.setOpsFillSketchId,
    onChangeOpsExtendEdge: ops.setOpsExtendEdge,
    onChangeOpsExtendMm: ops.setOpsExtendMm,
    onChangeOpsBlendTargetId: ops.setOpsBlendTargetId,
    onChangeOpsBlendBulge: ops.setOpsBlendBulge,
    onApplySurfaceOp: ops.applyOp,
  };
}

/** Manages Phase 7 P1 Core Surfacing (F4.4 Quad, F4.5 Auto, F4.6 Fill/Extend/Blend). */
export function useScanSurfaceP1Actions(args: {
  readonly host: FeatureHostContext;
  readonly bridge: ScanSessionBridge;
  readonly s: ScanSessionUiState;
  readonly selectionTriangles: readonly number[];
  readonly surfaces: readonly ScanSurfaceRecord[];
  readonly activeSurface: ScanSurfaceRecord | null;
  readonly setSurfaces: SetSurfaces;
  readonly setSelectedSurfaceId: (id: string | null) => void;
  readonly setTab: (t: ScanSurfaceTab) => void;
  readonly sketch3dChoices: readonly { readonly id: NodeId; readonly name: string }[];
}) {
  const quad = useQuadStateAndHandlers({
    host: args.host,
    bridge: args.bridge,
    s: args.s,
    setSurfaces: args.setSurfaces,
    setSelectedSurfaceId: args.setSelectedSurfaceId,
    surfacesCount: args.surfaces.length,
  });
  const auto = useAutoStateAndHandlers({
    host: args.host,
    bridge: args.bridge,
    s: args.s,
    selectionTriangles: args.selectionTriangles,
    surfacesCount: args.surfaces.length,
    setSurfaces: args.setSurfaces,
    setSelectedSurfaceId: args.setSelectedSurfaceId,
    setTab: args.setTab,
    loadQuadCage: quad.recompute,
  });
  const ops = useOpsStateAndHandlers(args);
  const quadOverlayPins = useMemo<readonly ScanSurfaceOverlayPin[]>(
    () =>
      (quad.quadCage?.vertices ?? []).map((v, i) => ({
        id: v.id,
        positionMm: v.position,
        label: `V${String(i)}`,
        kind: 'quad-vtx',
        pass: true,
      })),
    [quad.quadCage],
  );
  const quadOverlayEdges = useMemo(
    () =>
      (quad.quadCage?.edges ?? []).flatMap((e) => {
        const va = quad.quadCage?.vertices[e.a]?.position;
        const vb = quad.quadCage?.vertices[e.b]?.position;
        return va && vb ? [{ a: va, b: vb, crease: e.crease }] : [];
      }),
    [quad.quadCage],
  );
  return {
    p1Props: buildP1Props(quad, auto, ops),
    quadOverlayPins,
    quadOverlayEdges,
    opsLoops: ops.opsLoops,
  };
}
