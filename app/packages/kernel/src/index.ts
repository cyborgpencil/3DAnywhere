export {
  DEFAULT_VOLUME_TOLERANCE_MM3,
  KernelError,
  defaultVolumeSanityCheck,
  isKernelError,
  type Kernel,
  type KernelCallOptions,
  type KernelRestartEvent,
  type KernelRestartReason,
  type KernelSupervisorSnapshot,
  type VolumeCheckContext,
  type VolumeCheckResult,
  type VolumeSanityCheck,
} from './api/types';
export {
  DEFAULT_HEAP_RECYCLE_THRESHOLD_BYTES,
  CRASH_RESTART_WINDOW_MS,
  MAX_CRASH_RESTARTS_IN_WINDOW,
} from './api/kernelSupervisor';

export type {
  BooleanOpKind,
  BooleanRequest,
  BooleanResult,
  BoundingBoxMm,
  BridgeRayHitInfo,
  BridgeSelfIntersectionInfo,
  ExportMeshFormat,
  ExportMeshRequest,
  ExportMeshResult,
  ExportStepRequest,
  ExportStepResult,
  ExportStepTransform,
  ExtrudeRequest,
  ExtrudeResult,
  FeatureBrokenRef,
  FeatureRebuildReport,
  ImportIgesRequest,
  ImportIgesResult,
  ImportStepRequest,
  ImportStepResult,
  KernelAxisFrame,
  KernelBridgePoint,
  KernelCurve3D,
  KernelErrorCode,
  KernelErrorPayload,
  KernelEdgeInfo,
  KernelFaceInfo,
  KernelFacePlane,
  KernelHandleId,
  KernelMeshData,
  KernelMeshEdgeGroup,
  KernelMeshFaceGroup,
  KernelOpKind,
  KernelPlaneFrame,
  KernelProfile2D,
  KernelSegment3D,
  KernelTaggedFace,
  ProfileAxisLineMm,
  ProfileContourMm,
  ProfileHoleMm,
  ProfileLoopMm,
  ProfileSegmentMm,
  KernelProgressEvent,
  KernelRequestId,
  KernelRequestLane,
  KernelShapeSummary,
  KernelWorkerRequestMessage,
  KernelWorkerResponseMessage,
  MeasureElementKind,
  MeasureElementRequest,
  MeasureElementResult,
  ProfileBounds2DMm,
  RebuildRequest,
  RebuildResult,
  TessellateRequest,
  TessellateResult,
  TessellationQuality,
} from './protocol/types';

export {
  createKernelRequestQueue,
  type EnqueueKernelRequestParams,
  type EnqueuedKernelRequest,
  type KernelRequestQueue,
  type QueueExecutionContext,
} from './protocol/requestQueue';

export {
  MIN_BRIDGE_LENGTH_MM,
  JOIN_END_EXTENSION_MM,
  computeBridgeFrame,
  centerLoopAtOrigin,
  type BridgeFrame,
} from './rebuild/bridgeFrame';
export { flipSupportDirection, supportDirectionVector } from './rebuild/bridgeDirections';
export {
  BRIDGE_SURFACE_TOL_MM,
  castBridgeSupportRay,
  detectBridgeSegmentSelfIntersection,
  intersectRayMesh,
  isPointInExpandedBox,
  isPointOnOrInsideMesh,
  type RaycastMeshInput,
  type RayTriangleHit,
} from './rebuild/bridgeRayCast';
export {
  createKeepLastGoodState,
  filterActiveFeatures,
  hashFeatureInput,
  type FilteredFeatures,
  type KeepLastGoodState,
} from './rebuild/helpers';
export {
  assignSplitRoleSuffixes,
  baseRoleName,
  buildTopoSignatureForEdge,
  buildTopoSignatureForFace,
  classifyBrokenRef,
  computeDagFeaturePrevHash,
  normalizePointInBox,
  resolveTopoEdge,
  resolveTopoFace,
  toTopoGeomKind,
} from './rebuild/topoNaming';

export {
  createFakeKernel,
  type FakeKernelHookMeta,
  type FakeKernelOptions,
} from './fake/fakeKernel';

export {
  createOcctWorkerKernel,
  type OcctWorkerKernel,
  type OcctWorkerKernelOptions,
} from './api/occtWorkerKernel';

export {
  createOcctAppKernel,
  type OcctAppKernel,
  type OcctAppKernelOptions,
} from './api/occtAppKernel';

export type {
  SpikeInitResult,
  SpikeMemoryResult,
  SpikeRebuild10Result,
  SpikeStepRoundTripResult,
  SpikeWorkerOp,
  SpikeWorkerRequest,
  SpikeWorkerResponse,
} from './protocol/spikeTypes';
