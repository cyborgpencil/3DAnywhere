import type {
  BodyNode,
  FeatureHostContext,
  HostBodyMeshView,
  MeshRef,
  ModelSelectionRef,
  NodeId,
  ProjectDocument,
  ToolPreviewSpec,
  WorldSolidMesh,
} from '@3da/core';
import type { DepthMapBuffer, DepthMapSettings, PolygonMesh, ReliefMeshOptions } from '@3da/mesh';
import type { SelectionBarMode } from '@3da/ui';
import type * as MeshModeApi from './index';
import type { LoadedReliefImage } from './meshReliefImageIO';
import type { MeshBooleanJobInput, MeshBooleanJobOutput, MeshBooleanOp } from './meshBooleanTypes';
import type { MeshToolId } from './meshModeTools';
import type { MeshAddParams } from './ui/MeshAddMenu';
import type { MeshBooleanBodyOption } from './ui/MeshBooleanPanel';
import type { MeshConvertCandidate } from './ui/MeshEmptyCard';
import type { MeshMergeMode } from './ui/MeshMergePanel';

export type {
  MeshAddParams,
  MeshBooleanBodyOption,
  MeshBooleanOp,
  MeshConvertCandidate,
  MeshMergeMode,
  MeshToolId,
};

export type MeshExtrudeStatsLike = {
  readonly mesh: PolygonMesh | null;
  readonly beforeFaces: number;
  readonly afterFaces: number;
  readonly beforeVertices: number;
  readonly afterVertices: number;
};

export type MeshSelectedIds = {
  readonly vertices: readonly number[];
  readonly edges: readonly number[];
  readonly faces: readonly number[];
};

export type MeshFeatureApi<TImported = unknown> = Pick<
  typeof MeshModeApi,
  'MESH_BOOLEAN_JOB_KIND' | 'buildMeshModeRailActions'
> & {
  readonly meshDiagnostics: (mesh: PolygonMesh) => { readonly watertight: boolean };
  readonly decodeImageFileToRgba: (file: File, maxDim?: number) => Promise<LoadedReliefImage>;
  readonly computeDepthMapFromRgba: (
    rgba: Uint8ClampedArray | Uint8Array,
    width: number,
    height: number,
    settings?: DepthMapSettings,
  ) => DepthMapBuffer;
  readonly buildReliefPolygonMesh: (
    depth: DepthMapBuffer,
    options?: ReliefMeshOptions,
  ) => PolygonMesh;
  readonly getBodyMeshPolygon: (body: BodyNode | null, rev?: number) => PolygonMesh | null;
  readonly extractSelectedMeshIds: (
    selectedSolids: readonly ModelSelectionRef[],
    bodyId: NodeId,
  ) => MeshSelectedIds;
  readonly findFirstConvertCandidate: (
    doc: ProjectDocument,
    builtMeshes: readonly HostBodyMeshView[],
    imported: readonly TImported[],
  ) => MeshConvertCandidate | null;
  readonly computeMeshExtrudePreview: (
    mesh: PolygonMesh | null,
    selectedFaces: readonly number[],
    distanceMm: number,
    direction: 'normal' | 'z',
    faceMode: 'region' | 'each',
  ) => MeshExtrudeStatsLike;
  readonly buildMeshToolPreview: (args: {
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
  }) => ToolPreviewSpec | null;
  readonly makeMeshViewportSolids: (solids: readonly WorldSolidMesh[]) => readonly WorldSolidMesh[];
};

export type MeshModeSessionBridge<
  TImported = unknown,
  TFullFeature extends MeshFeatureApi<TImported> = MeshFeatureApi<TImported>,
> = {
  readonly loadFeature: () => Promise<TFullFeature>;
  readonly getLoadedFeature: () => TFullFeature | null;
  readonly subscribeMeshes: (cb: () => void) => () => void;
  readonly getMeshRegistryRevision: () => number;
  readonly getMeshFromStore: (rev: number, meshRef: MeshRef) => PolygonMesh | undefined;
  readonly subscribeImportedBodies: (cb: () => void) => () => void;
  readonly getImportedBodies: () => readonly TImported[];
  readonly parseMeshBodyId: (handleId: string) => NodeId | null;
  readonly ensureMeshBooleanWorkerRegistered: (mod: TFullFeature) => void;
  readonly commitBooleanMeshResult: (
    mod: TFullFeature,
    args: {
      readonly target: BodyNode;
      readonly tool: BodyNode;
      readonly keepTool: boolean;
      readonly positionsMm: Float32Array;
      readonly indices: Uint32Array;
      readonly opLabel: MeshBooleanOp;
    },
  ) => void;
  readonly applyMeshDeleteAction: (
    mod: TFullFeature,
    args: {
      readonly selectMode: SelectionBarMode;
      readonly activeBody: BodyNode | null;
      readonly activeMesh: PolygonMesh | null;
      readonly selectedSolids: readonly ModelSelectionRef[];
    },
  ) => void;
  readonly switchMeshSelectMode: (
    mod: TFullFeature,
    args: {
      readonly nextMode: SelectionBarMode;
      readonly activeBody: BodyNode | null;
      readonly activeMesh: PolygonMesh | null;
    },
  ) => void;
  readonly handleMeshTapHits: (
    mod: TFullFeature,
    args: {
      readonly hits: readonly ModelSelectionRef[];
      readonly mode: string;
      readonly fromBox?: boolean | undefined;
      readonly altPressed: boolean;
      readonly activeBody: BodyNode | null;
      readonly activeMesh: PolygonMesh | null;
    },
  ) => void;
  readonly runBooleanWorker: (
    key: string,
    input: MeshBooleanJobInput,
    onProgress: (done: number, total: number) => void,
  ) => { readonly promise: Promise<MeshBooleanJobOutput>; readonly cancel: () => void };
  readonly getSelectMode: () => SelectionBarMode;
  readonly setSelectMode: (mode: 'face') => void;
  readonly getBuiltMeshes: () => readonly HostBodyMeshView[];
};

export type MeshFeatureSessionDeps<
  TImported = unknown,
  TFullFeature extends MeshFeatureApi<TImported> = MeshFeatureApi<TImported>,
> = {
  readonly host: FeatureHostContext;
  readonly doc: ProjectDocument;
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly altKeyRef: { readonly current: boolean };
  readonly bridge: MeshModeSessionBridge<TImported, TFullFeature>;
};
