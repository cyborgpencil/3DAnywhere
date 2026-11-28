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
