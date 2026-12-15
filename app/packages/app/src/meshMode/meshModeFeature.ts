export { meshDiagnostics, mergeVerticesByDistance } from '@3da/mesh';
export { MeshExtrudeHandleOverlay } from './MeshExtrudeHandleOverlay';
export { extractSelectedMeshIds, selectAllMeshElements } from './meshSelectionHelpers';
export {
  applyMeshAddPrimitive,
  applyMeshDeleteAction,
  applyMeshExtrudeCommit,
  applyMeshMergeCommit,
  applyMeshSubdivideCommit,
  buildMeshToolPreview,
  computeMeshExtrudePreview,
  estimateSubdivideTriangles,
  handleMeshTapHits,
  makeMeshViewportSolids,
  switchMeshSelectMode,
} from './meshSessionHandlers';
export {
  commitBooleanMeshResult,
  convertBodyCandidateToMesh,
  ensureMeshBooleanWorkerRegistered,
  findFirstConvertCandidate,
  getBodyMeshPolygon,
} from './meshSessionHelpers';
export {
  MESH_BOOLEAN_JOB_KIND,
  MESH_MODE_COMMAND_ENTRIES,
  MeshAddMenu,
  MeshBooleanPanel,
  MeshEmptyCard,
  MeshExtrudePanel,
  MeshMergePanel,
  MeshSubdividePanel,
  buildMeshModeRailActions,
  createMeshBooleanRunner,
  type MeshAddParams,
  type MeshBooleanBodyOption,
  type MeshBooleanJobInput,
  type MeshBooleanJobOutput,
  type MeshBooleanOp,
  type MeshConvertCandidate,
  type MeshMergeMode,
  type MeshModeRailHandlers,
  type MeshPrimitiveKind,
  type MeshToolId,
} from '../../../features/mesh-mode/src/index';
