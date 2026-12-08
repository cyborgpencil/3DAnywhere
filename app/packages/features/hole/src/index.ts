export { HOLE_ACTION_ID, HOLE_DEFAULTS, HOLE_FEATURE_MANIFEST, HOLE_TOOL_ID } from './manifest';
export type {
  HoleDraft,
  HoleFacePlane,
  HoleFieldKey,
  HoleReferenceKind,
  HoleReferenceSpec,
  HoleValidationResult,
} from './types';
export {
  computePointFromHoleReference,
  computeReferenceMeasureSegment,
  inferEdgeNormalSign,
} from './holeReferenceMath';
export {
  face2DToWorldPoint,
  formatHoleSummary,
  sampleFaceCircleWorld,
  worldPointToFace2D,
} from './holePlaneMath';
export {
  applyHoleDraft,
  buildHoleFeature,
  buildHoleUpdatePatch,
  defaultHoleDraft,
  draftFromHoleFeature,
  nextHoleFeatureName,
  validateHoleDraft,
} from './applyHole';
export { HolePanel, type HolePanelProps } from './HolePanel';
