import type { BodyNode, CamStockSetup, NodeId, ProjectDocument } from '@3da/core';
import type { DepthMapBuffer, ReliefMeshOptions } from '@3da/mesh';
import type { MeshReliefStateSlice } from '../../../features/mesh-mode/src/useMeshReliefState';
import type { ReliefWoodMaterialId } from '../../../features/mesh-mode/src/meshReliefWood';
import type { ShowToast } from '../files/projectFileActions';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import type { AppRuntime } from '../runtime';
import type { MeshModeFeatureModule } from './meshModeLoader';
import { createAndCommitMeshBody, nextMeshBodyName } from './meshSessionHelpers';
import { meshHandleId } from './meshToWorldSolid';

export type SendReliefToCamPayload = {
  readonly bodyId: NodeId;
  readonly setup: CamStockSetup;
  readonly woodMaterial: ReliefWoodMaterialId;
  readonly reliefDepthMm: number;
};

const WOOD_MATERIAL_LABELS: Readonly<Record<ReliefWoodMaterialId, string>> = {
  'wood-soft': 'Softwood / Pine',
  plywood: 'Birch Plywood',
  'wood-hard': 'Hardwood / Walnut',
};

export function buildWoodReliefCamSetup(options: ReliefMeshOptions): CamStockSetup {
  const zMm = Number((options.baseThicknessMm + options.reliefDepthMm).toFixed(2));
  return {
    mode: 'fixed',
    marginXyMm: 0,
    marginZTopMm: 0,
    marginZBottomMm: 0,
    fixedSizeMm: { x: options.widthMm, y: options.heightMm, z: zMm },
    wcsOrigin: 'stock-top-center',
    wcsCode: 'G54',
    machine: 'carvera-air',
    safeZMm: 5,
    stockShape: 'box',
  };
}

export function commitReliefMeshBody(args: {
  readonly feature: MeshModeFeatureModule;
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly depth: DepthMapBuffer;
  readonly options: ReliefMeshOptions;
  readonly modelUi: ModelWorkspace;
  readonly setActiveBodyId: (id: NodeId) => void;
  readonly relief: Pick<
    MeshReliefStateSlice,
    'setGeneratedBodyId' | 'setGeneratedTriCount' | 'setStatusMessage' | 'setError'
  >;
  readonly showToast: ShowToast;
}): { readonly bodyId: NodeId; readonly triCount: number } {
  const mesh = args.feature.buildReliefPolygonMesh(args.depth, args.options);
  const triCount = args.feature.triangleCountOf(mesh);
  const name = nextMeshBodyName(args.doc, 'Relief');
  const bodyId = createAndCommitMeshBody(args.runtime, name, mesh, 'primitive');
  args.setActiveBodyId(bodyId);
  args.modelUi.setSelectedSolids(() => [{ kind: 'body', handleId: meshHandleId(bodyId) }]);
  args.relief.setGeneratedBodyId(bodyId);
  args.relief.setGeneratedTriCount(triCount);
  args.relief.setError(null);
  args.relief.setStatusMessage(`Generated ${name} (${triCount.toLocaleString()} tris)`);
  args.showToast(`Generated ${name} (${triCount.toLocaleString()} tris)`);
  return { bodyId, triCount };
}

export function resolveOrCommitReliefBodyId(args: {
  readonly feature: MeshModeFeatureModule;
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly modelUi: ModelWorkspace;
  readonly setActiveBodyId: (id: NodeId) => void;
  readonly relief: MeshReliefStateSlice;
  readonly showToast: ShowToast;
}): NodeId | null {
  const { depth, generatedBodyId, meshOptions } = args.relief;
  if (generatedBodyId) {
    const existing = args.doc.nodes[generatedBodyId] as BodyNode | undefined;
    if (existing?.kind === 'body') return existing.id;
  }
  if (!depth) return null;
  return commitReliefMeshBody({
    feature: args.feature,
    runtime: args.runtime,
    doc: args.doc,
    depth,
    options: meshOptions,
    modelUi: args.modelUi,
    setActiveBodyId: args.setActiveBodyId,
    relief: args.relief,
    showToast: args.showToast,
  }).bodyId;
}

export function formatWoodMaterialLabel(id: ReliefWoodMaterialId): string {
  return WOOD_MATERIAL_LABELS[id];
}

function sendReliefToCamAction(args: {
  readonly feature: MeshModeFeatureModule | null;
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly modelUi: ModelWorkspace;
  readonly setActiveBodyId: (id: NodeId) => void;
  readonly exitMeshMode: () => void;
  readonly relief: MeshReliefStateSlice;
  readonly showToast: ShowToast;
  readonly onSendReliefToCam?: ((payload: SendReliefToCamPayload) => void) | undefined;
}): void {
  if (!args.feature) return;
  const bodyId = resolveOrCommitReliefBodyId({
    feature: args.feature,
    runtime: args.runtime,
    doc: args.doc,
    modelUi: args.modelUi,
    setActiveBodyId: args.setActiveBodyId,
    relief: args.relief,
    showToast: args.showToast,
  });
  if (!bodyId) return;
  args.exitMeshMode();
  args.onSendReliefToCam?.({
    bodyId,
    setup: buildWoodReliefCamSetup(args.relief.meshOptions),
    woodMaterial: args.relief.woodMaterial,
    reliefDepthMm: args.relief.meshOptions.reliefDepthMm,
  });
}

export function buildReliefChromeProps(args: {
  readonly feature: MeshModeFeatureModule | null;
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly modelUi: ModelWorkspace;
  readonly setActiveBodyId: (id: NodeId) => void;
  readonly exitMeshMode: () => void;
  readonly relief: MeshReliefStateSlice;
  readonly showToast: ShowToast;
  readonly onSendReliefToCam?: ((payload: SendReliefToCamPayload) => void) | undefined;
}) {
  const { feature, runtime, doc, modelUi, setActiveBodyId, relief, showToast } = args;
  return {
    image: relief.image,
    settings: relief.settings,
    depth: relief.depth,
    meshOptions: relief.meshOptions,
    lockAspect: relief.lockAspect,
    livePreview: relief.livePreview,
    woodMaterial: relief.woodMaterial,
    busy: relief.busy,
    error: relief.error,
    statusMessage: relief.statusMessage,
    generatedTriCount: relief.generatedTriCount,
    onPickImageFile: (file: File) => {
      void relief.pickImageFile(file);
    },
    onChangeSettings: relief.updateSettings,
    onChangeMeshOptions: relief.updateMeshOptions,
    onToggleLockAspect: () => {
      relief.setLockAspect((v) => !v);
    },
    onToggleLivePreview: () => {
      relief.setLivePreview((v) => !v);
    },
    onChangeWoodMaterial: relief.setWoodMaterial,
    onStatusMessage: relief.setStatusMessage,
    onGenerateMesh: () => {
      if (!feature || !relief.depth) return;
      commitReliefMeshBody({
        feature,
        runtime,
        doc,
        depth: relief.depth,
        options: relief.meshOptions,
        modelUi,
        setActiveBodyId,
        relief,
        showToast,
      });
    },
    onSendToCam: () => {
      sendReliefToCamAction(args);
    },
  };
}
