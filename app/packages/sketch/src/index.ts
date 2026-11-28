export type {
  SketchSolveInput,
  SketchSolveResult,
  SketchSolveStatus,
  SketchSolver,
  SolverConflict,
} from './solver/types';

export {
  createFakeSolver,
  createToolSolverFacade,
  type FakeSolverOptions,
} from './solver/fakeSolver';

export {
  SPIKE_RECT_TARGET_HEIGHT_MM,
  SPIKE_RECT_TARGET_WIDTH_MM,
  buildRectangleSpikePrimitives,
  runPlanegcsSpike,
  type PlanegcsSpikeOptions,
  type PlanegcsSpikeResult,
} from './solver/planegcsSpike';

export {
  applyRectangleTypedSize,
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
  computeThreePointArc,
  sampleArcPoints,
  type ThreePointArcGeometry,
} from './geometry/arcMath';

export {
  DEFAULT_SNAP_GRID_MM,
  DEFAULT_SNAP_RADIUS_PX,
  DEFAULT_SNAP_SETTINGS,
  createSnapSettingsStore,
  setSnapEnabled,
  setSnapGridSize,
  toggleSnapType,
  type SnapSettings,
  type SnapSettingsStore,
  type SnapTypeKey,
} from './snapping/types';

export { snapPoint, type SnapInput } from './snapping/snapEngine';

export type { ClosedProfile, OpenPath, SketchTopologyAnalysis } from './loops/types';

export {
  collectIncidentDimensionsForPoint,
  detectSketchProfiles,
  findPartnerOpenEnds,
  measureSketchLineLengthMm,
} from './loops/detectLoops';
