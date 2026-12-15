export {
  FACE_NORMAL_TOL_RAD,
  FACE_OFFSET_TOL_MM,
  buildCameraViewPlaneFrame,
  computeFaceXAxis,
  formatFaceRoleLabel,
  pickPlanePreviewQuad,
  planesMatch,
  translateFacePlane,
  type OrientedPlaneFrame,
  type PickablePlaneQuad,
} from './planeMath';
export {
  collectHistoryTaggedFaces,
  matchPickedFace,
  resolveFacePlane,
  resolveFacePlaneStatus,
  wouldSketchPlaneChangeCreateCycle,
} from './resolve';
export { evaluateSelectedFaceForSketch } from './selection';
export {
  extractFaceBoundarySegments,
  findFaceIdForPlane,
  type WorldBoundarySegment,
} from './outline';
export {
  buildCreateSketchOnFaceCommands,
  buildCreateSketchOnFreePlaneCommands,
  buildCreateSketchOnViewPlaneCommands,
  type CreatedFaceSketch,
} from './createSketchOnFace';
export {
  framesCoplanar,
  resolveAutoSketchPlaneTarget,
  type AutoSketchPlaneTarget,
  type ExistingPickablePlane,
} from './autoSketchPlane';
export {
  planChangeSketchPlane,
  type ChangeSketchPlanePlan,
  type SketchPlaneChangeTarget,
} from './changeSketchPlane';
export {
  buildCanonicalFaceOutline2D,
  matchReferenceEntitiesInPlace,
  projectWorldToFacePlane,
  type CanonicalOutline2D,
  type CanonicalOutlineCircle,
  type CanonicalOutlineEdge,
  type MatchedReferenceEntities,
} from './outlineReferences';
export { detectFullCircleLoop2D } from './circleOutlineFit';
export {
  planSyncSketchFaceReferences,
  type FaceReferenceStatus,
  type SyncFaceReferencesPlan,
} from './syncReferences';
export {
  buildProjectEntities,
  expandPicks,
  planProjectionSync,
  projectPickKey,
  projectSource,
  togglePick,
  type ProjectBody,
  type ProjectEntities,
  type ProjectPickItem,
  type ProjectPickKind,
  type ProjectResult,
  type ProjectSource,
  type ProjectedGeometry,
  type ProjectionSyncPlan,
} from './projectEdges';
export type {
  BuiltFaceResults,
  FaceMatchResult,
  FacePlane,
  FacePlaneBrokenReason,
  FacePlaneSource,
  FeatureTaggedFaces,
  PickedSolidFaceGroup,
  PickedSolidMesh,
  PickedSolidRef,
  ResolvedFacePlane,
  SelectedFaceEvaluation,
  TaggedFaceRecord,
} from './types';
