import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  getMeshBodies,
  isFeatureEnabled,
  type BodyNode,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import { isComputeJobCancelledError, type JobHandle } from '@3da/compute';
import type { ModelSelectionRef, ToolPreviewSpec } from '@3da/render';
import type { ModelSelectMode, SelectionBarMode } from '@3da/ui';
import { getImportedBodies, subscribeImportedBodies } from '../files/importRegistry';
import type { ShowToast } from '../files/projectFileActions';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import type { AppRuntime } from '../runtime';
import {
  useMeshChromeRenderer,
  useMeshKeyboardShortcuts,
  useMeshRailActions,
  type MeshModeSessionDeps,
} from './meshChromeHandlers';
import type {
  MeshAddParams,
  MeshBooleanBodyOption,
  MeshBooleanJobOutput,
  MeshBooleanOp,
  MeshMergeMode,
  MeshToolId,
} from './meshModeFeature';
import {
  getLoadedMeshModeFeature,
  loadMeshModeFeature,
  type MeshModeFeatureModule,
} from './meshModeLoader';
import { getMeshRegistryRevision, getMeshStore, subscribeMeshes } from './meshRegistry';
import { parseMeshBodyId } from './meshToWorldSolid';

export type { MeshModeSessionDeps } from './meshChromeHandlers';

function useMeshUiState() {
  const [active, setActive] = useState(false);
  const [feature, setFeature] = useState<MeshModeFeatureModule | null>(() =>
    getLoadedMeshModeFeature(),
  );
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

function useBooleanWorkerRunner(runtime: AppRuntime, showToast: ShowToast) {
  const [busy, setBusy] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const jobRef = useRef<JobHandle<MeshBooleanJobOutput> | null>(null);

  const cancelJob = useCallback(() => {
    jobRef.current?.cancel();
    jobRef.current = null;
    setBusy(false);
  }, []);

  const runBoolean = useCallback(
    async (args: {
      readonly mod: MeshModeFeatureModule;
      readonly op: MeshBooleanOp;
      readonly target: BodyNode;
      readonly tool: BodyNode;
      readonly keepTool: boolean;
      readonly onDone: () => void;
    }) => {
      const targetMesh = args.mod.getBodyMeshPolygon(args.target);
      const toolMesh = args.mod.getBodyMeshPolygon(args.tool);
      if (!targetMesh || !toolMesh) return;
      args.mod.ensureMeshBooleanWorkerRegistered(runtime, args.mod.MESH_BOOLEAN_JOB_KIND);
      setBusy(true);
      setError(null);
      setProgressPct(5);
      const handle = args.mod.createMeshBooleanRunner(runtime.compute).run(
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
        (p) => {
          setProgressPct(p.total > 0 ? Math.round((p.done / p.total) * 100) : 0);
        },
      );
      jobRef.current = handle;
      try {
        const out = await handle.promise;
        args.mod.commitBooleanMeshResult({
          runtime,
          target: args.target,
          tool: args.tool,
          keepTool: args.keepTool,
          positionsMm: out.positionsMm,
          indices: out.indices,
          showToast,
          opLabel: args.op,
        });
        args.onDone();
      } catch (err: unknown) {
        if (!isComputeJobCancelledError(err)) {
          setError(err instanceof Error ? err.message : 'Mesh Boolean failed.');
        }
      } finally {
        jobRef.current = null;
        setBusy(false);
      }
    },
    [runtime, showToast],
  );

  return { busy, progressPct, error, setError, cancelJob, runBoolean };
}

function resolveActiveMeshBody(
  meshBodies: readonly BodyNode[],
  activeBodyId: NodeId | null,
  selectedSolids: readonly ModelSelectionRef[],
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

function computeExtrudePreviewState(
  s: ReturnType<typeof useMeshUiState>,
  activeMesh: ReturnType<NonNullable<MeshModeFeatureModule>['getBodyMeshPolygon']>,
  faces: readonly number[],
) {
  if (!s.feature) {
    return { mesh: null, beforeFaces: 0, afterFaces: 0, beforeVertices: 0, afterVertices: 0 };
  }
  return s.active && s.activeTool === 'extrude'
    ? s.feature.computeMeshExtrudePreview(
        activeMesh,
        faces,
        s.extrudeDistanceMm,
        s.extrudeDirection,
        s.extrudeFaceMode,
      )
    : s.feature.computeMeshExtrudePreview(activeMesh, [], 0, 'normal', 'region');
}

function useMeshDerivedState(
  doc: ProjectDocument,
  modelUi: ModelWorkspace,
  s: ReturnType<typeof useMeshUiState>,
) {
  const meshRev = useSyncExternalStore(subscribeMeshes, getMeshRegistryRevision);
  const imported = useSyncExternalStore(subscribeImportedBodies, getImportedBodies);
  const meshBodies = useMemo(() => getMeshBodies(doc), [doc]);
  const activeBody = useMemo(
    () => resolveActiveMeshBody(meshBodies, s.activeBodyId, modelUi.selectedSolids),
    [meshBodies, modelUi.selectedSolids, s.activeBodyId],
  );
  const activeMesh = useMemo(
    () => (s.active && s.feature ? s.feature.getBodyMeshPolygon(activeBody, meshRev) : null),
    [activeBody, meshRev, s.active, s.feature],
  );
  const selectedIds = useMemo(
    () =>
      activeBody && s.feature
        ? s.feature.extractSelectedMeshIds(modelUi.selectedSolids, activeBody.id)
        : { vertices: [], edges: [], faces: [] },
    [activeBody, modelUi.selectedSolids, s.feature],
  );
  const convertCandidate = useMemo(
    () =>
      s.active && s.feature && meshBodies.length === 0
        ? s.feature.findFirstConvertCandidate(doc, modelUi.builtMeshes ?? [], imported)
        : null,
    [doc, imported, meshBodies.length, modelUi.builtMeshes, s.active, s.feature],
  );
  const booleanBodies = useMemo<readonly MeshBooleanBodyOption[]>(() => {
    const store = getMeshStore(meshRev);
    const mod = s.active ? (s.feature ?? getLoadedMeshModeFeature()) : null;
    return meshBodies.map((b) => {
      const m = b.meshRef ? store.get(b.meshRef) : undefined;
      return {
        id: b.id,
        name: b.name,
        watertight: m && mod ? mod.meshDiagnostics(m).watertight : false,
      };
    });
  }, [meshBodies, meshRev, s.active, s.feature]);
  const extrudePreview = useMemo(
    () => computeExtrudePreviewState(s, activeMesh, selectedIds.faces),
    [activeMesh, s, selectedIds.faces],
  );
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

function useMeshModeLifecycle(
  runtime: AppRuntime,
  modelUi: ModelWorkspace,
  s: ReturnType<typeof useMeshUiState>,
  boolRunner: ReturnType<typeof useBooleanWorkerRunner>,
) {
  const exit = useCallback(() => {
    boolRunner.cancelJob();
    s.setActiveTool(null);
    s.setActive(false);
  }, [boolRunner, s]);
  const enter = useCallback(async () => {
    if (!isFeatureEnabled('meshMode')) return;
    s.setActive(true);
    if (modelUi.selectMode === 'body') modelUi.onSelectMode('face');
    const mod = await loadMeshModeFeature();
    s.setFeature(mod);
  }, [modelUi, s]);
  useEffect(
    () =>
      runtime.modeHost.registerSlot({
        id: 'mesh-mode-session',
        modeId: 'mesh',
        isActive: () => s.active,
        cancel: exit,
      }),
    [exit, runtime.modeHost, s.active],
  );
  return { exit, enter };
}

function useMeshDeleteAndModeCallbacks(
  deps: MeshModeSessionDeps,
  s: ReturnType<typeof useMeshUiState>,
  d: ReturnType<typeof useMeshDerivedState>,
) {
  const { runtime, modelUi, showToast } = deps;
  const deleteSelected = useCallback(() => {
    s.feature?.applyMeshDeleteAction({
      runtime,
      selectMode: modelUi.selectMode,
      activeBody: d.activeBody,
      activeMesh: d.activeMesh,
      selectedSolids: modelUi.selectedSolids,
      setSelectedSolids: modelUi.setSelectedSolids,
      showToast,
    });
  }, [
    d.activeBody,
    d.activeMesh,
    modelUi.selectMode,
    modelUi.selectedSolids,
    modelUi.setSelectedSolids,
    runtime,
    s.feature,
    showToast,
  ]);
  const onSelectModeConvert = useCallback(
    (nextMode: SelectionBarMode) => {
      if (nextMode !== 'body') s.lastSubModeRef.current = nextMode;
      s.feature?.switchMeshSelectMode({
        nextMode,
        activeBody: d.activeBody,
        activeMesh: d.activeMesh,
        modelUi,
      });
    },
    [d.activeBody, d.activeMesh, modelUi, s.feature, s.lastSubModeRef],
  );
  return { deleteSelected, onSelectModeConvert };
}

function useMeshLifecycleAndSelection(
  deps: MeshModeSessionDeps,
  s: ReturnType<typeof useMeshUiState>,
  d: ReturnType<typeof useMeshDerivedState>,
  boolRunner: ReturnType<typeof useBooleanWorkerRunner>,
) {
  const { runtime, modelUi } = deps;
  const altKeyRef = useRef(false);
  const { exit, enter } = useMeshModeLifecycle(runtime, modelUi, s, boolRunner);
  const { deleteSelected, onSelectModeConvert } = useMeshDeleteAndModeCallbacks(deps, s, d);
  const wireProps = {
    active: s.active,
    feature: s.feature,
    activeTool: s.activeTool,
    activeBody: d.activeBody,
    activeMesh: d.activeMesh,
    selectedFacesCount: d.selectedIds.faces.length,
    modelUi,
    altKeyRef,
    onOpenAdd: () => {
      s.setActiveTool('add');
    },
    onOpenExtrude: () => {
      s.setActiveTool('extrude');
    },
    onOpenMerge: () => {
      s.setActiveTool('merge');
    },
    onDelete: deleteSelected,
    onCloseTool: () => {
      s.setActiveTool(null);
    },
    onToggleTab: () => {
      onSelectModeConvert(modelUi.selectMode === 'body' ? s.lastSubModeRef.current : 'body');
    },
  };
  useMeshKeyboardShortcuts(wireProps);
  const { setSelectedSolids } = modelUi;
  const { activeBody, activeMesh } = d;
  const { feature } = s;
  const onSelectHits = useCallback(
    (hits: readonly ModelSelectionRef[], mode: ModelSelectMode, fromBox?: boolean) => {
      feature?.handleMeshTapHits({
        hits,
        mode,
        fromBox,
        altPressed: altKeyRef.current,
        activeBody,
        activeMesh,
        setSelectedSolids,
      });
    },
    [activeBody, activeMesh, feature, setSelectedSolids],
  );
  return { exit, enter, deleteSelected, onSelectModeConvert, onSelectHits };
}

/** Lazily loads Mesh Mode (`Alt+3`) UI, sub-element picking/editing, and `manifold-3d` Boolean worker. */
export function useMeshModeSession(deps: MeshModeSessionDeps) {
  const s = useMeshUiState();
  const d = useMeshDerivedState(deps.doc, deps.modelUi, s);
  const boolRunner = useBooleanWorkerRunner(deps.runtime, deps.showToast);
  const { exit, enter, deleteSelected, onSelectModeConvert, onSelectHits } =
    useMeshLifecycleAndSelection(deps, s, d, boolRunner);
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
            extrudePreviewMesh: d.extrudePreview.mesh,
            activeMesh: d.activeMesh,
            activeBodyId: d.activeBody?.id ?? null,
            subdivideCuts: s.subdivideCuts,
            subdivideSmoothPct: s.subdivideSmoothPct,
            selectedFaces: d.selectedIds.faces,
          })
        : null,
    [d.activeBody?.id, d.activeMesh, d.extrudePreview.mesh, d.selectedIds.faces, s],
  );
  const railActions = useMeshRailActions(s, d, deleteSelected, () => {
    boolRunner.setError(null);
    s.setActiveTool('boolean');
  });
  const renderChrome = useMeshChromeRenderer(
    deps,
    s,
    d,
    boolRunner,
    effectiveTargetId,
    effectiveToolId,
  );
  const viewportSolids = useCallback(
    (solids: Parameters<NonNullable<MeshModeFeatureModule>['makeMeshViewportSolids']>[0]) =>
      s.feature ? s.feature.makeMeshViewportSolids(solids) : solids,
    [s.feature],
  );
  return {
    active: s.active,
    activeTool: s.activeTool,
    activeBody: d.activeBody,
    toolPreview,
    railActions,
    enter,
    exit,
    viewportSolids,
    onSelectModeConvert,
    onSelectHits,
    renderChrome,
  };
}

export type MeshModeSession = ReturnType<typeof useMeshModeSession>;
