import { removeMeshBodyCommand, type BodyNode, type NodeId, type ProjectDocument } from '@3da/core';
import {
  deleteMeshElements,
  extrudeFaces,
  faceCountOf,
  mergeVerticesAtCenter,
  mergeVerticesByDistance,
  subdivideMesh,
  triangleCountOf,
  vertexCountOf,
  type PolygonMesh,
} from '@3da/mesh';
import type { ModelSelectionRef, ToolPreviewSpec, WorldSolidMesh } from '@3da/render';
import type { ModelSelectMode, SelectionBarMode } from '@3da/ui';
import { applySolidHits } from '../model/modelSelectLayerHelpers';
import type { ShowToast } from '../files/projectFileActions';
import type { AppRuntime } from '../runtime';
import type { MeshAddParams, MeshMergeMode, MeshToolId } from './meshModeFeature';
import {
  convertMeshSelectionMode,
  expandMeshEdgeLoop,
  extractSelectedMeshIds,
  remapModelMeshSelection,
} from './meshSelectionHelpers';
import {
  buildPrimitivePolygonMesh,
  commitMeshEditVersion,
  createAndCommitMeshBody,
  nextMeshBodyName,
} from './meshSessionHelpers';
import { meshHandleId, polygonMeshToWorldData } from './meshToWorldSolid';

export function computeMeshExtrudePreview(
  mesh: PolygonMesh | null,
  faceIndices: readonly number[],
  distanceMm: number,
  direction: 'normal' | 'z',
  faceMode: 'region' | 'each',
) {
  if (!mesh || faceIndices.length === 0) {
    return {
      mesh: null,
      beforeFaces: mesh ? faceCountOf(mesh) : 0,
      afterFaces: mesh ? faceCountOf(mesh) : 0,
      beforeVertices: mesh ? vertexCountOf(mesh) : 0,
      afterVertices: mesh ? vertexCountOf(mesh) : 0,
    };
  }
  const res = extrudeFaces(mesh, faceIndices, { distanceMm, direction, mode: faceMode });
  return {
    mesh: res.mesh,
    beforeFaces: faceCountOf(mesh),
    afterFaces: faceCountOf(res.mesh),
    beforeVertices: vertexCountOf(mesh),
    afterVertices: vertexCountOf(res.mesh),
  };
}

export function estimateSubdivideTriangles(
  mesh: PolygonMesh | null,
  selectedFaces: readonly number[],
  cuts: number,
): number {
  if (!mesh) return 0;
  const base = triangleCountOf(mesh);
  if (selectedFaces.length === 0) return base * (cuts + 1) * (cuts + 1);
  const ratio = selectedFaces.length / Math.max(1, faceCountOf(mesh));
  const unchanged = Math.round(base * (1 - ratio));
  const sub = Math.round(base * ratio * (cuts + 1) * (cuts + 1));
  return unchanged + sub;
}

export function buildMeshToolPreview(args: {
  readonly active: boolean;
  readonly activeTool: MeshToolId | null;
  readonly addParams: MeshAddParams;
  readonly reliefPreviewMesh?: PolygonMesh | null | undefined;
  readonly extrudePreviewMesh: PolygonMesh | null;
  readonly activeMesh: PolygonMesh | null;
  readonly activeBodyId: NodeId | null;
  readonly subdivideCuts: number;
  readonly subdivideSmoothPct: number;
  readonly selectedFaces: readonly number[];
}): ToolPreviewSpec | null {
  if (!args.active) return null;
  if (args.activeTool === 'add') {
    const poly = buildPrimitivePolygonMesh(args.addParams);
    return { tone: 'add', meshes: [polygonMeshToWorldData(poly, 'preview-add')] };
  }
  if (args.activeTool === 'relief' && args.reliefPreviewMesh) {
    return {
      tone: 'add',
      meshes: [polygonMeshToWorldData(args.reliefPreviewMesh, 'preview-relief')],
    };
  }
  if (args.activeTool === 'extrude' && args.extrudePreviewMesh) {
    return {
      tone: 'add',
      meshes: [polygonMeshToWorldData(args.extrudePreviewMesh, 'preview-extrude')],
    };
  }
  if (args.activeTool === 'subdivide' && args.activeMesh && args.activeBodyId) {
    try {
      const res = subdivideMesh(args.activeMesh, {
        faceIndices: args.selectedFaces.length > 0 ? args.selectedFaces : undefined,
        cuts: args.subdivideCuts,
        smoothness: args.subdivideSmoothPct / 100,
      });
      return {
        tone: 'add',
        meshes: [polygonMeshToWorldData(res.mesh, 'preview-subdiv')],
      };
    } catch {
      return null;
    }
  }
  return null;
}

export function applyMeshAddPrimitive(
  runtime: AppRuntime,
  doc: ProjectDocument,
  addParams: MeshAddParams,
  setActiveBodyId: (id: NodeId) => void,
  setSelectedSolids: (fn: (cur: ModelSelectionRef[]) => ModelSelectionRef[]) => void,
  setActiveTool: (t: MeshToolId | null) => void,
  showToast: ShowToast,
): void {
  const poly = buildPrimitivePolygonMesh(addParams);
  const label = addParams.kind.charAt(0).toUpperCase() + addParams.kind.slice(1);
  const name = nextMeshBodyName(doc, `Mesh${label}`);
  const bodyId = createAndCommitMeshBody(runtime, name, poly, 'primitive');
  setActiveBodyId(bodyId);
  setSelectedSolids(() => [{ kind: 'body', handleId: meshHandleId(bodyId) }]);
  setActiveTool(null);
  showToast(`Added ${name}`);
}

export function applyMeshExtrudeCommit(args: {
  readonly runtime: AppRuntime;
  readonly activeBody: BodyNode | null;
  readonly activeMesh: PolygonMesh | null;
  readonly selectedFaces: readonly number[];
  readonly distanceMm: number;
  readonly direction: 'normal' | 'z';
  readonly faceMode: 'region' | 'each';
  readonly setSelectedSolids: (fn: (cur: ModelSelectionRef[]) => ModelSelectionRef[]) => void;
  readonly setActiveTool: (t: MeshToolId | null) => void;
  readonly showToast: ShowToast;
}): void {
  const { activeBody, activeMesh, selectedFaces } = args;
  if (!activeBody || !activeMesh || selectedFaces.length === 0) return;
  const res = extrudeFaces(activeMesh, selectedFaces, {
    distanceMm: args.distanceMm,
    direction: args.direction,
    mode: args.faceMode,
  });
  const nextVer = commitMeshEditVersion(args.runtime, activeBody, res.mesh, 'Extrude mesh faces');
  args.setSelectedSolids((cur) => remapModelMeshSelection(cur, activeBody.id, res.remap, nextVer));
  args.setActiveTool(null);
  args.showToast(`Extruded ${String(selectedFaces.length)} face(s)`);
}

export function applyMeshSubdivideCommit(args: {
  readonly runtime: AppRuntime;
  readonly activeBody: BodyNode | null;
  readonly activeMesh: PolygonMesh | null;
  readonly selectedFaces: readonly number[];
  readonly cuts: number;
  readonly smoothPct: number;
  readonly setSelectedSolids: (fn: (cur: ModelSelectionRef[]) => ModelSelectionRef[]) => void;
  readonly setActiveTool: (t: MeshToolId | null) => void;
  readonly showToast: ShowToast;
}): void {
  const { activeBody, activeMesh, selectedFaces } = args;
  if (!activeBody || !activeMesh) return;
  try {
    const res = subdivideMesh(activeMesh, {
      faceIndices: selectedFaces.length > 0 ? selectedFaces : undefined,
      cuts: args.cuts,
      smoothness: args.smoothPct / 100,
    });
    const nextVer = commitMeshEditVersion(args.runtime, activeBody, res.mesh, 'Subdivide mesh');
    args.setSelectedSolids((cur) =>
      remapModelMeshSelection(cur, activeBody.id, res.remap, nextVer),
    );
    args.setActiveTool(null);
    args.showToast(
      res.warning
        ? `Subdivided (${String(res.triangleCount)} tris — large mesh warning)`
        : `Subdivided (${String(res.triangleCount)} tris)`,
      res.warning ? 'warn' : 'success',
    );
  } catch (err: unknown) {
    args.showToast(err instanceof Error ? err.message : 'Subdivide failed.', 'warn');
  }
}

export function applyMeshMergeCommit(args: {
  readonly runtime: AppRuntime;
  readonly activeBody: BodyNode | null;
  readonly activeMesh: PolygonMesh | null;
  readonly mode: MeshMergeMode;
  readonly thresholdMm: number;
  readonly selectedVertices: readonly number[];
  readonly setSelectedSolids: (fn: (cur: ModelSelectionRef[]) => ModelSelectionRef[]) => void;
  readonly setActiveTool: (t: MeshToolId | null) => void;
  readonly showToast: ShowToast;
}): void {
  const { activeBody, activeMesh, selectedVertices } = args;
  if (!activeBody || !activeMesh) return;
  if (args.mode === 'center') {
    if (selectedVertices.length < 2) return;
    const res = mergeVerticesAtCenter(activeMesh, selectedVertices);
    const nextVer = commitMeshEditVersion(
      args.runtime,
      activeBody,
      res.mesh,
      'Merge vertices at center',
    );
    args.setSelectedSolids((cur) =>
      remapModelMeshSelection(cur, activeBody.id, res.remap, nextVer),
    );
    args.setActiveTool(null);
    args.showToast(`Merged ${String(selectedVertices.length)} vertices at center`);
    return;
  }
  const res = mergeVerticesByDistance(
    activeMesh,
    args.thresholdMm,
    selectedVertices.length >= 2 ? selectedVertices : undefined,
  );
  const nextVer = commitMeshEditVersion(
    args.runtime,
    activeBody,
    res.mesh,
    'Merge vertices by distance',
  );
  args.setSelectedSolids((cur) => remapModelMeshSelection(cur, activeBody.id, res.remap, nextVer));
  args.setActiveTool(null);
  args.showToast(`Removed ${String(res.removedCount)} vertex(es)`);
}

export function applyMeshDeleteAction(args: {
  readonly runtime: AppRuntime;
  readonly selectMode: SelectionBarMode;
  readonly activeBody: BodyNode | null;
  readonly activeMesh: PolygonMesh | null;
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly setSelectedSolids: (fn: (cur: ModelSelectionRef[]) => ModelSelectionRef[]) => void;
  readonly showToast: ShowToast;
}): void {
  const { activeBody, activeMesh, selectedSolids, setSelectedSolids, showToast } = args;
  if (!activeBody || !activeMesh) return;
  const sel = extractSelectedMeshIds(selectedSolids, activeBody.id);
  const target: { kind: 'vertex' | 'edge' | 'face'; ids: readonly number[] } | null =
    sel.faces.length > 0
      ? { kind: 'face', ids: sel.faces }
      : sel.edges.length > 0
        ? { kind: 'edge', ids: sel.edges }
        : sel.vertices.length > 0
          ? { kind: 'vertex', ids: sel.vertices }
          : null;
  if (!target) {
    const bodyHandle = meshHandleId(activeBody.id);
    if (args.selectMode === 'body' || selectedSolids.some((s) => s.handleId === bodyHandle)) {
      args.runtime.store.dispatch(removeMeshBodyCommand(activeBody.id));
      setSelectedSolids((cur) => cur.filter((s) => s.handleId !== bodyHandle));
      showToast(`Deleted ${activeBody.name}`);
      return;
    }
    showToast('Select vertices, edges, or faces (or switch to Body)', 'warn');
    return;
  }
  try {
    const res = deleteMeshElements(activeMesh, target.kind, target.ids);
    const nextVer = commitMeshEditVersion(
      args.runtime,
      activeBody,
      res.mesh,
      `Delete ${target.kind}(s)`,
    );
    setSelectedSolids((cur) => remapModelMeshSelection(cur, activeBody.id, res.remap, nextVer));
    showToast(`Deleted ${String(target.ids.length)} ${target.kind}(s)`);
  } catch (err: unknown) {
    showToast(err instanceof Error ? err.message : 'Cannot delete remaining faces.', 'warn');
  }
}

export function handleMeshTapHits(args: {
  readonly hits: readonly ModelSelectionRef[];
  readonly mode: ModelSelectMode;
  readonly fromBox?: boolean | undefined;
  readonly altPressed: boolean;
  readonly activeBody: BodyNode | null;
  readonly activeMesh: PolygonMesh | null;
  readonly setSelectedSolids: (fn: (cur: ModelSelectionRef[]) => ModelSelectionRef[]) => void;
}): void {
  const first = args.hits[0];
  if (
    args.altPressed &&
    !args.fromBox &&
    first?.kind === 'edge' &&
    first.edgeId !== undefined &&
    args.activeBody &&
    args.activeMesh &&
    first.handleId === meshHandleId(args.activeBody.id)
  ) {
    const bodyId = args.activeBody.id;
    const mesh = args.activeMesh;
    const edgeId = first.edgeId;
    args.setSelectedSolids((cur) => expandMeshEdgeLoop(mesh, bodyId, edgeId, cur, args.mode));
    return;
  }
  args.setSelectedSolids((cur) => applySolidHits(cur, args.hits, args.mode, args.fromBox));
}

export function switchMeshSelectMode(args: {
  readonly nextMode: SelectionBarMode;
  readonly activeBody: BodyNode | null;
  readonly activeMesh: PolygonMesh | null;
  readonly modelUi: {
    readonly selectMode: SelectionBarMode;
    readonly selectedSolids: readonly ModelSelectionRef[];
    readonly setSelectedSolids: (fn: (cur: ModelSelectionRef[]) => ModelSelectionRef[]) => void;
    readonly onSelectMode: (m: SelectionBarMode) => void;
  };
}): void {
  const { nextMode, activeBody, activeMesh, modelUi } = args;
  if (nextMode === modelUi.selectMode) return;
  const preserved =
    activeBody && activeMesh
      ? convertMeshSelectionMode(activeMesh, activeBody.id, modelUi.selectedSolids, nextMode)
      : [];
  modelUi.onSelectMode(nextMode);
  if (preserved.length > 0) modelUi.setSelectedSolids(() => preserved);
}

export function makeMeshViewportSolids(solids: readonly WorldSolidMesh[]): WorldSolidMesh[] {
  return solids.map((s) => (s.handleId.startsWith('mesh:') ? s : { ...s, ghost: true }));
}
