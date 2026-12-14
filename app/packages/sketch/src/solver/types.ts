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
  /**
   * Live drag moves set this: the blocked-move check then runs at most once per 50 ms and only
   * when the target changed, reusing the last blocker ids in between. Drag end and every other
   * caller leave it off and get an exact search.
   */
  readonly throttleBlockerSearch?: boolean | undefined;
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
  /** Minimum time between two blocked-move searches for the same drag (default 50 ms). */
  readonly blockerSearchIntervalMs?: number | undefined;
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

export type SketchSolverBackend = 'main-thread' | 'worker' | 'main-thread-fallback';

export type AsyncSketchSolveLane = 'drag' | 'commit';

export type AsyncSketchSolveOptions = {
  readonly lane?: AsyncSketchSolveLane | undefined;
};

export type AsyncSketchSolver = {
  readonly ready: Promise<void>;
  readonly isReady: () => boolean;
  readonly getBackend: () => SketchSolverBackend;
  readonly solveAsync: (
    input: SketchSolveInput,
    options?: AsyncSketchSolveOptions,
  ) => Promise<SketchSolveResult>;
  readonly cancelPendingDrag: () => void;
  readonly dispose: () => void;
};

export type SolverWorkerMessageEvent = {
  readonly data: unknown;
};

export type SolverWorkerErrorEvent = {
  readonly message?: string | undefined;
};

export type SolverWorkerLike = {
  readonly postMessage: (message: unknown) => void;
  readonly terminate: () => void;
  readonly addEventListener: {
    (type: 'message', listener: (event: SolverWorkerMessageEvent) => void): void;
    (type: 'error', listener: (event: SolverWorkerErrorEvent) => void): void;
  };
  readonly removeEventListener: {
    (type: 'message', listener: (event: SolverWorkerMessageEvent) => void): void;
    (type: 'error', listener: (event: SolverWorkerErrorEvent) => void): void;
  };
};
