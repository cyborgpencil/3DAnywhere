export type {
  AsyncSketchSolveLane,
  AsyncSketchSolveOptions,
  AsyncSketchSolver,
  ManagedSketchSolver,
  PlanegcsSketchSolver,
  PlanegcsSolverOptions,
  SketchSolveDragTarget,
  SketchSolveInput,
  SketchSolveResult,
  SketchSolveStatus,
  SketchSolver,
  SketchSolverBackend,
  SolverConflict,
  SolverWorkerErrorEvent,
  SolverWorkerLike,
  SolverWorkerMessageEvent,
} from './solver/types';

export {
  SketchSolveSupersededError,
  createPlanegcsWorkerMessageHandler,
  isSketchSolveSupersededError,
  toSerializableSolverOptions,
  type SketchSolverWorkerInitOptions,
  type SketchSolverWorkerRequest,
  type SketchSolverWorkerResponse,
} from './solver/solverWorkerProtocol';

export {
  createAsyncSketchSolver,
  createMainThreadAsyncSketchSolver,
  type AsyncSketchSolverOptions,
} from './solver/asyncSolverAdapter';

export { DRAG_REACH_TOL_MM, MAX_BLOCKER_RESOLVES } from './solver/dragBlockers';

export {
  createFakeSolver,
  createToolSolverFacade,
  type FakeSolverOptions,
} from './solver/fakeSolver';

export {
  buildPlanegcsModel,
  type ArcSolverMeta,
  type ConstraintRefEntry,
  type MappedPlanegcsModel,
} from './solver/planegcsMapper';

export {
  createManagedPlanegcsSolver,
  createPlanegcsSolverFromWrapper,
  initPlanegcsSolver,
} from './solver/planegcsSolver';

export {
  createLazyManagedPlanegcsSolver,
  type LazyManagedSketchSolver,
  type LazyPlanegcsSolverOptions,
} from './solver/lazyPlanegcsSolver';

export {
  applySolveResultToSketch,
  buildApplySolveCommands,
  measureDimensionValue,
} from './solver/applySolution';

export {
  evaluateCandidateConstraints,
  evaluateCandidateDimensions,
  evaluateEditedDimension,
  getDimensionUnitLabel,
  toSolveFn,
  type OverConstraintEvaluation,
  type SolveFn,
} from './solver/overConstraint';

export {
  SPIKE_RECT_TARGET_HEIGHT_MM,
  SPIKE_RECT_TARGET_WIDTH_MM,
  buildRectangleSpikePrimitives,
  runPlanegcsSpike,
  type PlanegcsSpikeOptions,
  type PlanegcsSpikeResult,
} from './solver/planegcsSpike';

export {
  applyCenterRectangleTypedSize,
  applyRectangleTypedSize,
  computeCenterRectangleCorners,
  computeLineEndpointFromPolar,
  computeLineMetrics,
  computeRectangleCorners,
  distanceMm,
  midpointMm,
  roundCoordMm,
  type LineMetrics,
  type RectangleCorners,
} from './geometry/primitives';

export {
  computeArcThroughPointFromRadius,
  computeArcThroughPointFromSweep,
  computeCenterArcFromPoints,
  computeCenterArcFromSweep,
  computeTangentArcFromVector,
  computeThreePointArc,
  computeThreePointCircle,
  sampleArcPoints,
  type DerivedArcPoints,
  type ThreePointArcGeometry,
  type ThreePointCircleGeometry,
} from './geometry/arcMath';

export {
  POLYGON_DEFAULT_SIDES,
  POLYGON_MAX_SIDES,
  POLYGON_MIN_SIDES,
  clampPolygonSides,
  computePolygonApothemMm,
  computePolygonVertexRadiusMm,
  computeRegularPolygonVertices,
  type PolygonFitMode,
} from './geometry/polygonMath';

export {
  isPointOnMirrorAxis,
  mirrorPointAcrossAxis,
  mirrorPointAcrossLine,
  planSketchMirror,
  resolveSketchMirrorAxis,
  type MirrorAxis,
  type MirrorPlanOptions,
  type SketchMirrorPlan,
} from './geometry/mirrorMath';

export {
  applyTrimPatchToSketch,
  findSketchTrimTarget,
  planSketchDragTrim,
  type DragTrimPlan,
  type TrimCandidate,
  type TrimCleanUp,
  type TrimFindOptions,
  type TrimMode,
} from './geometry/trimMath';

export {
  computeSplineCurvatureComb,
  computeSplineTangentHandles,
  isSplineClosedPoints,
  isSplineEntityClosed,
  sampleSplinePoints,
  type SplineCurvatureCombTooth,
  type SplineCurveMode,
  type SplineSampleOptions,
  type SplineTangentHandles,
} from './geometry/splineMath';

export {
  computeEllipseAngleDeg,
  computeEllipseFromCornerBox,
  ellipseAxisEndpointsMm,
  ellipseBoundsMm,
  ellipseFocus1Mm,
  nearestPointOnEllipse,
  normalizeAngleDeg,
  normalizeEllipseRadii,
  sampleEllipsePoints,
  type EllipseAxisEndpoints,
  type NormalizedEllipseParams,
} from './geometry/ellipseMath';

export {
  DEFAULT_ENTITY_PICK_RADIUS_PX,
  DEFAULT_POINT_PICK_RADIUS_PX,
  getEntityDisplayName,
  pickSketchEntity,
  pointToLineDistanceMm,
  projectPointOntoInfiniteLine,
} from './geometry/picking';

export {
  computeDimensionGeometry,
  formatDimensionDisplayValue,
  formatDimensionLabelText,
  type DimensionLeaderGeometry,
} from './dimensions/placement';

export {
  CONSTRAINT_DEFINITIONS,
  CONSTRAINT_GLYPH_BY_KIND,
  CONSTRAINT_LABEL_BY_KIND,
  buildConstraintsForSelection,
  formatConstraintDescription,
  getApplicableConstraintKinds,
  type ConstraintTypeDefinition,
} from './constraints/rules';

export {
  computeConstraintIconPlacements,
  type ConstraintIconPlacement,
} from './constraints/placement';

export {
  AUTO_CONSTRAINT_ANGLE_TOL_DEG,
  buildArcTangentAutoConstraints,
  buildGeometricLineAutoConstraints,
  buildPointSnapAutoConstraints,
  buildSegmentSnapAutoConstraints,
  type DrawnSegment,
  type PointSnapConstraintInput,
  type SegmentSnapConstraintInput,
} from './constraints/autoConstraints';

export {
  DEFAULT_SNAP_GRID_MM,
  DEFAULT_SNAP_RADIUS_PX,
  DEFAULT_SNAP_SETTINGS,
  MAX_SNAP_RADIUS_PX,
  MIN_SNAP_RADIUS_PX,
  createSnapSettingsStore,
  setGridShown,
  setSnapEnabled,
  setSnapGridSize,
  setSnapRadiusPx,
  toggleSnapType,
  type SnapSettings,
  type SnapSettingsStore,
  type SnapTypeKey,
} from './snapping/types';

export { snapPoint, type SnapInput } from './snapping/snapEngine';
export { collectRectCrossSectionCandidates, type RectSnapLine } from './snapping/rectSnap';

export {
  idsInsideSelectBox,
  isCrossingSelectBox,
  sampleHitsBox,
  type ScreenSample,
  type SelectBoxPx,
} from './selection/boxSelect';
export {
  findConnectedSketchEdges,
  findConnectedSketchEdgesFromPoint,
  idsInsideSelectCircle,
  idsInsideSelectLasso,
  idsUnderPaintBrush,
  type SelectCirclePx,
  type SelectModifierOp,
  type SelectPointPx,
  type SelectToolKind,
} from './selection/selectTools';
export {
  DEFAULT_LINEAR_ARRAY,
  linearArrayCopyCount,
  linearArrayOffsets,
  MAX_ARRAY_COPIES,
  MAX_ARRAY_COUNT,
  normalizeLinearArray,
  type LinearArrayParams,
} from './selection/arrayPlan';

export type { ClosedProfile, OpenPath, SketchTopologyAnalysis } from './loops/types';
export {
  buildCircleProfileSegments,
  buildSegmentsFromWalk,
  computeProfileAreaMm2,
  computeProfileBoundsMm,
  computeProfileSignedAreaMm2,
  type ProfilePathSegmentsMm,
  type ProfileSegmentMm,
  type WalkSegmentEdge,
} from './loops/profileSegments';

export {
  collectIncidentDimensionsForPoint,
  detectSketchProfiles,
  findPartnerOpenEnds,
  measureSketchLineLengthMm,
} from './loops/detectLoops';
export {
  buildPickableProfileRegions,
  buildProfileRegions,
  findProfileRegionAtPoint,
  isPointInPolygonMm,
  isPointInProfileRegion,
  type ProfileRegion,
} from './loops/profileRegions';
export {
  detectOpenChainPaths,
  detectOpenChainPolylinesMm,
  detectSketchEdgePaths,
  type OpenChainPathMm,
} from './loops/openChains';
export { thickenOpenPolylineMm, polygonAreaMm2 } from './loops/thicken';

export {
  computeThreePointArc3D,
  distance3DMm,
  extract3DSketchCurvesAndProfiles,
  fitPlaneToPoints3D,
  getSketchPoint3D,
  projectPoint3DToPlane,
  sampleArc3DPoints,
  sampleSpline3DPoints,
  type CurveSegment3D,
  type Extracted3DSketchGeometry,
  type ExtractedCoplanarProfile3D,
  type ExtractedCurve3D,
  type FittedPlane3D,
  type PlaneFrame3D,
  type ThreePointArc3DGeometry,
} from './geometry/sketch3dMath';
