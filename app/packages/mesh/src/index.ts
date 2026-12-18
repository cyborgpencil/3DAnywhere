export {
  MeshError,
  type MeshEditResult,
  type MeshElementKind,
  type MeshElementRef,
  type MeshErrorCode,
  type MeshRemap,
  type PolygonMesh,
  type TriangleIndex,
} from './types';
export {
  checkTriangleBudget,
  createPolygonMesh,
  faceCorners,
  faceCountOf,
  faceNormal,
  fromTriangles,
  meshBounds,
  triangleCountOf,
  triangulate,
  vertexCountOf,
  type TriangleBudget,
} from './polygonMesh';
export {
  boundaryEdges,
  buildEdgeTable,
  edgeCountOf,
  edgeLoop,
  facesOfEdge,
  meshDiagnostics,
  vertexFaces,
  type EdgeTable,
  type MeshDiagnostics,
} from './topology';
export { decodeMesh, encodeMesh } from './binaryCodec';
export { createMeshBinaryStore, type MeshBinaryStore } from './store';
export { identityRemap, remapElementRefs } from './remap';
export { weldVertices } from './weld';
export {
  createCubeMesh,
  createCylinderMesh,
  createPlaneMesh,
  createSphereMesh,
} from './primitives';
export { exportMeshAttachments, importMeshAttachments } from './attachments';
export { extrudeFaces, type ExtrudeDirection, type ExtrudeFacesOptions } from './extrudeFaces';
export { subdivideMesh, type SubdivideOptions, type SubdivideResult } from './subdivideMesh';
export {
  mergeVerticesAtCenter,
  mergeVerticesByDistance,
  type MergeByDistanceResult,
} from './mergeElements';
export { deleteMeshElements } from './deleteElements';
export { polygonMeshFromTessellation } from './convertBrep';
export {
  DEFAULT_DEPTH_MAP_SETTINGS,
  computeDepthMapFromRgba,
  computeDepthMapStats,
  depthMapToPreviewRgba,
  resampleDepthMap,
  type DepthChannelMode,
  type DepthMapBuffer,
  type DepthMapSettings,
  type DepthMapStats,
} from './depthMap';
export {
  DEFAULT_RELIEF_MESH_OPTIONS,
  buildReliefPolygonMesh,
  resolveReliefGridDimensions,
  type ReliefBorderStyle,
  type ReliefMeshOptions,
} from './reliefMesh';
