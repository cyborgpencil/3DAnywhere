import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  getMeshBodies,
  type BodyNode,
  type FeatureHostContext,
  type ModelSelectionRef,
  type NodeId,
  type ProjectDocument,
  type ToolPreviewSpec,
  type WorldSolidMesh,
} from '@3da/core';
import { isComputeJobCancelledError } from '@3da/compute';
import type { ModelSelectMode, SelectionBarMode } from '@3da/ui';
import type {
  MeshAddParams,
  MeshBooleanBodyOption,
  MeshBooleanOp,
  MeshFeatureApi,
  MeshFeatureSessionDeps,
  MeshMergeMode,
  MeshModeSessionBridge,
  MeshToolId,
} from './meshSessionBridge';
import { useMeshReliefState } from './useMeshReliefState';

export type {
  MeshExtrudeStatsLike,
  MeshFeatureApi,
  MeshFeatureSessionDeps,
  MeshModeSessionBridge,
} from './meshSessionBridge';

function useMeshUiState<TFullFeature>(getLoaded: () => TFullFeature | null) {
  const [active, setActive] = useState(false);
  const [feature, setFeature] = useState<TFullFeature | null>(() => getLoaded());
  const [activeTool, setActiveTool] = useState<MeshToolId | null>(null);
  const [activeBodyId, setActiveBodyId] = useState<NodeId | null>(null);
  const [addParams, setAddParams] = useState<MeshAddParams>({
    kind: 'cube',
    sizeMm: 24,
    heightMm: 24,
    subdivisions: 2,
    segments: 16,
    rings: 8,
  });
  const [extrudeDistanceMm, setExtrudeDistanceMm] = useState(12);
  const [extrudeDirection, setExtrudeDirection] = useState<'normal' | 'z'>('normal');
  const [extrudeFaceMode, setExtrudeFaceMode] = useState<'region' | 'each'>('region');
  const [subdivideCuts, setSubdivideCuts] = useState(1);
  const [subdivideSmoothPct, setSubdivideSmoothPct] = useState(0);
  const [mergeMode, setMergeMode] = useState<MeshMergeMode>('distance');
  const [mergeThresholdMm, setMergeThresholdMm] = useState(0.5);
  const [booleanOp, setBooleanOp] = useState<MeshBooleanOp>('subtract');
  const [booleanTargetId, setBooleanTargetId] = useState('');
  const [booleanToolId, setBooleanToolId] = useState('');
  const [booleanKeepTool, setBooleanKeepTool] = useState(false);
  const lastSubModeRef = useRef<SelectionBarMode>('face');
  return {
    active,
    setActive,
    feature,
    setFeature,
    activeTool,
    setActiveTool,
    activeBodyId,
    setActiveBodyId,
    addParams,
    setAddParams,
    extrudeDistanceMm,
    setExtrudeDistanceMm,
    extrudeDirection,
    setExtrudeDirection,
    extrudeFaceMode,
    setExtrudeFaceMode,
    subdivideCuts,
    setSubdivideCuts,
    subdivideSmoothPct,
    setSubdivideSmoothPct,
    mergeMode,
    setMergeMode,
    mergeThresholdMm,
    setMergeThresholdMm,
    booleanOp,
    setBooleanOp,
    booleanTargetId,
    setBooleanTargetId,
    booleanToolId,
    setBooleanToolId,
    booleanKeepTool,
    setBooleanKeepTool,
    lastSubModeRef,
  };
}

function useBooleanWorkerRunner<TImported, TFullFeature extends MeshFeatureApi<TImported>>(
  bridge: MeshModeSessionBridge<TImported, TFullFeature>,
) {
  const [busy, setBusy] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);

  const cancelJob = useCallback(() => {
    cancelRef.current?.();
    cancelRef.current = null;
    setBusy(false);
  }, []);

  const runBoolean = useCallback(
    async (args: {
      readonly mod: TFullFeature;
      readonly op: MeshBooleanOp;
      readonly target: BodyNode;
      readonly tool: BodyNode;
      readonly keepTool: boolean;
      readonly onDone: () => void;
    }) => {
      const targetMesh = args.mod.getBodyMeshPolygon(args.target);
      const toolMesh = args.mod.getBodyMeshPolygon(args.tool);
      if (!targetMesh || !toolMesh) return;
      bridge.ensureMeshBooleanWorkerRegistered(args.mod);
      setBusy(true);
      setError(null);
      setProgressPct(5);
      const handle = bridge.runBooleanWorker(
        `mesh-bool:${args.target.id}:${args.tool.id}`,
        {
          op: args.op,
          targetPositionsMm: targetMesh.positionsMm,
          targetFaceOffsets: targetMesh.faceOffsets,
          targetFaceIndices: targetMesh.faceIndices,
          toolPositionsMm: toolMesh.positionsMm,
          toolFaceOffsets: toolMesh.faceOffsets,
          toolFaceIndices: toolMesh.faceIndices,
        },
        (done, total) => {
          setProgressPct(total > 0 ? Math.round((done / total) * 100) : 0);
        },
      );
      cancelRef.current = handle.cancel;
      try {
        const out = await handle.promise;
        bridge.commitBooleanMeshResult(args.mod, {
          target: args.target,
          tool: args.tool,
          keepTool: args.keepTool,
          positionsMm: out.positionsMm,
          indices: out.indices,
          opLabel: args.op,
        });
        args.onDone();
      } catch (err: unknown) {
        if (!isComputeJobCancelledError(err)) {
          setError(err instanceof Error ? err.message : 'Mesh Boolean failed.');
        }
      } finally {
        cancelRef.current = null;
        setBusy(false);
      }
    },
    [bridge],
  );

  return { busy, progressPct, error, setError, cancelJob, runBoolean };
}

function resolveActiveMeshBody(
  meshBodies: readonly BodyNode[],
  activeBodyId: NodeId | null,
  selectedSolids: readonly ModelSelectionRef[],
  parseMeshBodyId: (handleId: string) => NodeId | null,
): BodyNode | null {
  const fromSelection = selectedSolids
    .map((r) => parseMeshBodyId(r.handleId))
    .find((id) => id !== null);
  if (fromSelection) {
    const hit = meshBodies.find((b) => b.id === fromSelection);
    if (hit) return hit;
  }
  if (activeBodyId) {
    const hit = meshBodies.find((b) => b.id === activeBodyId);
    if (hit) return hit;
  }
  return meshBodies[meshBodies.length - 1] ?? null;
}

function useMeshDerivedState<TImported, TFullFeature extends MeshFeatureApi<TImported>>(
  doc: ProjectDocument,
  selectedSolids: readonly ModelSelectionRef[],
  s: ReturnType<typeof useMeshUiState<TFullFeature>>,
  bridge: MeshModeSessionBridge<TImported, TFullFeature>,
) {
  const meshRev = useSyncExternalStore(bridge.subscribeMeshes, bridge.getMeshRegistryRevision);
  const imported = useSyncExternalStore(bridge.subscribeImportedBodies, bridge.getImportedBodies);
  const meshBodies = useMemo(() => getMeshBodies(doc), [doc]);
  const activeBody = useMemo(
    () => resolveActiveMeshBody(meshBodies, s.activeBodyId, selectedSolids, bridge.parseMeshBodyId),
    [bridge.parseMeshBodyId, meshBodies, selectedSolids, s.activeBodyId],
  );
  const activeMesh = useMemo(
    () => (s.active && s.feature ? s.feature.getBodyMeshPolygon(activeBody, meshRev) : null),
    [activeBody, meshRev, s.active, s.feature],
  );
  const selectedIds = useMemo(
    () =>
      activeBody && s.feature
        ? s.feature.extractSelectedMeshIds(selectedSolids, activeBody.id)
        : { vertices: [], edges: [], faces: [] },
    [activeBody, s.feature, selectedSolids],
  );
  const convertCandidate = useMemo(
    () =>
      s.active && s.feature && meshBodies.length === 0
        ? s.feature.findFirstConvertCandidate(doc, bridge.getBuiltMeshes(), imported)
        : null,
    [bridge, doc, imported, meshBodies.length, s.active, s.feature],
  );
  const booleanBodies = useMemo<readonly MeshBooleanBodyOption[]>(() => {
    const mod = s.active ? (s.feature ?? bridge.getLoadedFeature()) : null;
    return meshBodies.map((b) => {
      const m = b.meshRef ? bridge.getMeshFromStore(meshRev, b.meshRef) : undefined;
      return {
        id: b.id,
        name: b.name,
        watertight: m && mod ? mod.meshDiagnostics(m).watertight : false,
      };
    });
  }, [bridge, meshBodies, meshRev, s.active, s.feature]);
  const extrudePreview = useMemo(() => {
    if (!s.feature) {
      return { mesh: null, beforeFaces: 0, afterFaces: 0, beforeVertices: 0, afterVertices: 0 };
    }
    return s.active && s.activeTool === 'extrude'
      ? s.feature.computeMeshExtrudePreview(
          activeMesh,
          selectedIds.faces,
          s.extrudeDistanceMm,
          s.extrudeDirection,
          s.extrudeFaceMode,
        )
      : s.feature.computeMeshExtrudePreview(activeMesh, [], 0, 'normal', 'region');
  }, [activeMesh, s, selectedIds.faces]);

  return {
    imported,
    meshBodies,
    activeBody,
    activeMesh,
    selectedIds,
    convertCandidate,
    booleanBodies,
    extrudePreview,
  };
}

function useMeshSelectionActions<TImported, TFullFeature extends MeshFeatureApi<TImported>>(
  host: FeatureHostContext,
  bridge: MeshModeSessionBridge<TImported, TFullFeature>,
  s: ReturnType<typeof useMeshUiState<TFullFeature>>,
  d: ReturnType<typeof useMeshDerivedState<TImported, TFullFeature>>,
  boolRunner: ReturnType<typeof useBooleanWorkerRunner<TImported, TFullFeature>>,
  selectedSolids: readonly ModelSelectionRef[],
  altKeyRef: { readonly current: boolean },
) {
  const exit = useCallback(() => {
    boolRunner.cancelJob();
    s.setActiveTool(null);
    s.setActive(false);
  }, [boolRunner, s]);

  const enter = useCallback(async () => {
    s.setActive(true);
    if (bridge.getSelectMode() === 'body') bridge.setSelectMode('face');
    const mod = await bridge.loadFeature();
    s.setFeature(mod);
  }, [bridge, s]);

  useEffect(
    () =>
      host.modeHost.registerSlot({
        id: 'mesh-mode-session',
        modeId: 'mesh',
        isActive: () => s.active,
        cancel: exit,
      }),
    [exit, host.modeHost, s.active],
  );

  const deleteSelected = useCallback(() => {
    if (!s.feature) return;
    bridge.applyMeshDeleteAction(s.feature, {
      selectMode: bridge.getSelectMode(),
      activeBody: d.activeBody,
      activeMesh: d.activeMesh,
      selectedSolids,
    });
  }, [bridge, d.activeBody, d.activeMesh, s.feature, selectedSolids]);

  const onSelectModeConvert = useCallback(
    (nextMode: SelectionBarMode) => {
      if (nextMode !== 'body') s.lastSubModeRef.current = nextMode;
      if (!s.feature) return;
      bridge.switchMeshSelectMode(s.feature, {
        nextMode,
        activeBody: d.activeBody,
        activeMesh: d.activeMesh,
      });
    },
    [bridge, d.activeBody, d.activeMesh, s.feature, s.lastSubModeRef],
  );

  const { activeBody, activeMesh } = d;
  const { feature } = s;
  const onSelectHits = useCallback(
    (hits: readonly ModelSelectionRef[], mode: ModelSelectMode, fromBox?: boolean) => {
      if (!feature) return;
      bridge.handleMeshTapHits(feature, {
        hits,
        mode,
        fromBox,
        altPressed: altKeyRef.current,
        activeBody,
        activeMesh,
      });
    },
    [activeBody, activeMesh, altKeyRef, bridge, feature],
  );

  return { exit, enter, deleteSelected, onSelectModeConvert, onSelectHits };
}

/** Feature-owned Mesh Mode (`Alt+3`) state & domain logic hook using `FeatureHostContext`. */
export function useMeshModeSession<
  TImported = unknown,
  TFullFeature extends MeshFeatureApi<TImported> = MeshFeatureApi<TImported>,
>(deps: MeshFeatureSessionDeps<TImported, TFullFeature>) {
  const { host, doc, selectedSolids, altKeyRef, bridge } = deps;
  const s = useMeshUiState<TFullFeature>(bridge.getLoadedFeature);
  const d = useMeshDerivedState(doc, selectedSolids, s, bridge);
  const boolRunner = useBooleanWorkerRunner(bridge);
  const relief = useMeshReliefState(s.feature, s.activeTool);
  const sel = useMeshSelectionActions(host, bridge, s, d, boolRunner, selectedSolids, altKeyRef);

  const effectiveTargetId =
    d.booleanBodies.find((b) => b.id === s.booleanTargetId)?.id ??
    d.activeBody?.id ??
    d.booleanBodies[0]?.id ??
    '';
  const effectiveToolId =
    d.booleanBodies.find((b) => b.id === s.booleanToolId && b.id !== effectiveTargetId)?.id ??
    d.booleanBodies.find((b) => b.id !== effectiveTargetId)?.id ??
    '';

  const toolPreview: ToolPreviewSpec | null = useMemo(
    () =>
      s.feature
        ? s.feature.buildMeshToolPreview({
            active: s.active,
            activeTool: s.activeTool,
            addParams: s.addParams,
            reliefPreviewMesh: relief.previewMesh,
            extrudePreviewMesh: d.extrudePreview.mesh,
            activeMesh: d.activeMesh,
            activeBodyId: d.activeBody?.id ?? null,
            subdivideCuts: s.subdivideCuts,
            subdivideSmoothPct: s.subdivideSmoothPct,
            selectedFaces: d.selectedIds.faces,
          })
        : null,
    [
      d.activeBody?.id,
      d.activeMesh,
      d.extrudePreview.mesh,
      d.selectedIds.faces,
      relief.previewMesh,
      s,
    ],
  );

  const viewportSolids = useCallback(
    (solids: readonly WorldSolidMesh[]) =>
      s.feature ? s.feature.makeMeshViewportSolids(solids) : solids,
    [s.feature],
  );

  return {
    s,
    d,
    boolRunner,
    relief,
    effectiveTargetId,
    effectiveToolId,
    toolPreview,
    ...sel,
    viewportSolids,
    toggleTab: () => {
      sel.onSelectModeConvert(
        bridge.getSelectMode() === 'body' ? s.lastSubModeRef.current : 'body',
      );
    },
  };
}
