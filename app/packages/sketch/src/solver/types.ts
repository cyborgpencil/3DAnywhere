import type { NodeId, SketchConstraint, SketchDimension, SketchEntity, Vec2Mm } from '@3da/core';

export type SketchSolveDragTarget = {
  readonly pointId: NodeId;
  readonly targetMm: Vec2Mm;
};

export type SketchSolveInput = {
  readonly entities: Readonly<Record<NodeId, SketchEntity>>;
  readonly constraints: Readonly<Record<NodeId, SketchConstraint>>;
  readonly dimensions: Readonly<Record<NodeId, SketchDimension>>;
  readonly dragTarget?: SketchSolveDragTarget | undefined;
};

export type SketchSolveStatus = 'solved' | 'under-constrained' | 'over-constrained' | 'failed';

export type SolverConflict = {
  readonly id: NodeId;
  readonly source: 'constraint' | 'dimension';
  readonly reason: string;
  readonly relatedIds: readonly NodeId[];
};

export type SketchSolveResult = {
  readonly status: SketchSolveStatus;
  readonly ok: boolean;
  readonly dof: number;
  readonly positions: Readonly<Record<NodeId, Vec2Mm>>;
  readonly circleDiameters?: Readonly<Record<NodeId, number>> | undefined;
  readonly reachedMm?: Vec2Mm | undefined;
  readonly blockerIds?: readonly NodeId[] | undefined;
  readonly conflicts: readonly SolverConflict[];
  readonly redundantIds: readonly NodeId[];
  readonly error?: string | undefined;
  readonly timedOut?: boolean | undefined;
};

export type SketchSolver = {
  readonly solve: (input: SketchSolveInput) => SketchSolveResult;
};

export type PlanegcsSolverOptions = {
  readonly wasmUrl?: string | undefined;
  readonly useDefaultLocateFile?: boolean | undefined;
  readonly maxIterations?: number | undefined;
  readonly convergenceThreshold?: number | undefined;
  readonly timeoutMs?: number | undefined;
  readonly now?: (() => number) | undefined;
};

export type PlanegcsSketchSolver = SketchSolver & {
  readonly dispose: () => void;
};

export type ManagedSketchSolver = SketchSolver & {
  readonly ready: Promise<void>;
  readonly isReady: () => boolean;
  readonly subscribeReady: (listener: () => void) => () => void;
  readonly dispose: () => void;
};
