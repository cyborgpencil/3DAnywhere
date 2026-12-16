export { HOLE_ACTION_ID, HOLE_DEFAULTS, HOLE_FEATURE_MANIFEST, HOLE_TOOL_ID } from './manifest';
export type {
  HoleDraft,
  HoleFacePlane,
  HoleFieldKey,
  HoleReferenceKind,
  HoleReferenceSpec,
  HoleThreadDraft,
  HoleValidationResult,
} from './types';
export {
  DEFAULT_THREAD_SIZE_BY_SYSTEM,
  defaultHoleThreadDraft,
  holeThreadDraftFromSpec,
  listSizesForThreadSystem,
  matchClosestThreadForDiameter,
  resolveHoleThreadSpec,
} from './holeThreadResolve';
export {
  applyHoleSpacingPattern,
  computeEdgeTangent2d,
  computePointFromHoleReference,
  computeReferenceMeasureSegment,
  computeSensibleHoleOffsetMm,
  flipHoleReferenceSide,
  formatFriendlyEdgeName,
  formatFriendlyFaceName,
  formatFriendlyVertexName,
  holeSpacingWarning,
  inferEdgeNormalSign,
  solveTwoHoleReferences2D,
} from './holeReferenceMath';
export {
  face2DToWorldPoint,
  formatHoleSummary,
  orthonormalizeHolePlane,
  sampleFaceCircleWorld,
  worldPointToFace2D,
} from './holePlaneMath';
export { buildHoleGhostMeshes, type HoleGhostHoverInput } from './holeGhostMesh';
export {
  layoutHoleCallouts,
  type HoleCalloutInput,
  type HoleCalloutPos,
} from './holeCalloutLayout';
export {
  applyHoleDraft,
  buildHoleFeature,
  buildHoleUpdatePatch,
  defaultHoleDraft,
  draftFromHoleFeature,
  nextHoleFeatureName,
  validateHoleDraft,
} from './applyHole';
export { estimateCylinderFromFaceGroup, type CylinderMeshInput } from './cylinderFit';
export { HolePanel, type HolePanelProps } from './HolePanel';
