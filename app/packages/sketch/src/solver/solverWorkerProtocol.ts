import type {
  PlanegcsSketchSolver,
  PlanegcsSolverOptions,
  SketchSolveInput,
  SketchSolveResult,
} from './types';

/** Serializable initialization options passed across the sketch solver worker boundary. */
export type SketchSolverWorkerInitOptions = {
  readonly wasmUrl?: string | undefined;
  readonly useDefaultLocateFile?: boolean | undefined;
  readonly maxIterations?: number | undefined;
  readonly convergenceThreshold?: number | undefined;
  readonly timeoutMs?: number | undefined;
  readonly blockerSearchIntervalMs?: number | undefined;
};

export type SketchSolverWorkerRequest =
  | { readonly type: 'init'; readonly options?: SketchSolverWorkerInitOptions | undefined }
  | { readonly type: 'solve'; readonly id: number; readonly input: SketchSolveInput }
  | { readonly type: 'dispose' };

export type SketchSolverWorkerResponse =
  | { readonly type: 'ready' }
  | { readonly type: 'init-error'; readonly error: string }
  | { readonly type: 'result'; readonly id: number; readonly result: SketchSolveResult }
  | { readonly type: 'error'; readonly id: number; readonly error: string };

/** Error raised when a queued live-drag solve is replaced or cancelled by a newer pointer event. */
export class SketchSolveSupersededError extends Error {
  readonly code = 'SOLVE_SUPERSEDED';

  constructor(message = 'Sketch solve superseded by newer drag event.') {
    super(message);
    this.name = 'SketchSolveSupersededError';
  }
}

/** True when an error indicates a coalesced or cancelled live-drag solve rather than a fault. */
export function isSketchSolveSupersededError(err: unknown): boolean {
  return (
    err instanceof SketchSolveSupersededError ||
    (typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { readonly code?: unknown }).code === 'SOLVE_SUPERSEDED')
  );
}

/** Picks only structured-clone-safe PlanegcsSolverOptions fields for worker initialization. */
export function toSerializableSolverOptions(
  options?: PlanegcsSolverOptions,
): SketchSolverWorkerInitOptions | undefined {
  if (!options) return undefined;
  return {
    ...(options.wasmUrl !== undefined ? { wasmUrl: options.wasmUrl } : {}),
    ...(options.useDefaultLocateFile !== undefined
      ? { useDefaultLocateFile: options.useDefaultLocateFile }
      : {}),
    ...(options.maxIterations !== undefined ? { maxIterations: options.maxIterations } : {}),
    ...(options.convergenceThreshold !== undefined
      ? { convergenceThreshold: options.convergenceThreshold }
      : {}),
    ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
    ...(options.blockerSearchIntervalMs !== undefined
      ? { blockerSearchIntervalMs: options.blockerSearchIntervalMs }
      : {}),
  };
}

/** Handles `init`, `solve`, and `dispose` messages inside the planegcs sketch solver worker. */
export function createPlanegcsWorkerMessageHandler(
  postResponse: (response: SketchSolverWorkerResponse) => void,
  initSolverFn: (options?: PlanegcsSolverOptions) => Promise<PlanegcsSketchSolver>,
): (request: SketchSolverWorkerRequest) => void {
  let solver: PlanegcsSketchSolver | null = null;
  let initPromise: Promise<PlanegcsSketchSolver | null> | null = null;
  let initError: string | null = null;
  let disposed = false;

  const startInit = (
    options?: SketchSolverWorkerInitOptions,
  ): Promise<PlanegcsSketchSolver | null> => {
    if (initPromise) return initPromise;
    initPromise = initSolverFn(options)
      .then((created) => {
        if (disposed) {
          created.dispose();
          return null;
        }
        solver = created;
        postResponse({ type: 'ready' });
        return created;
      })
      .catch((err: unknown) => {
        initError = err instanceof Error ? err.message : String(err);
        postResponse({ type: 'init-error', error: initError });
        return null;
      });
    return initPromise;
  };

  const runSolve = (id: number, input: SketchSolveInput): void => {
    if (disposed) {
      postResponse({ type: 'error', id, error: 'Sketch solver worker has been disposed.' });
      return;
    }
    const execWithSolver = (active: PlanegcsSketchSolver | null): void => {
      if (disposed || !active) {
        postResponse({
          type: 'error',
          id,
          error: initError ?? 'Sketch solver worker failed to initialize.',
        });
        return;
      }
      try {
        const result = active.solve(input);
        postResponse({ type: 'result', id, result });
      } catch (err: unknown) {
        postResponse({
          type: 'error',
          id,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    };
    if (solver) {
      execWithSolver(solver);
      return;
    }
    void startInit().then(execWithSolver);
  };

  return (request: SketchSolverWorkerRequest): void => {
    if (request.type === 'init') {
      void startInit(request.options);
    } else if (request.type === 'solve') {
      runSolve(request.id, request.input);
    } else {
      disposed = true;
      solver?.dispose();
      solver = null;
    }
  };
}
