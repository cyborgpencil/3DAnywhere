import {
  getSketchNode,
  isFeatureEnabled,
  type DocumentStore,
  type ToolSolverFacade,
  type Unsubscribe,
} from '@3da/core';
import {
  createAsyncSketchSolver,
  createLazyManagedPlanegcsSolver,
  createToolSolverFacade,
  isSketchSolveSupersededError,
  toSolveFn,
  type AsyncSketchSolver,
  type LazyManagedSketchSolver,
  type ManagedSketchSolver,
  type SketchSolveResult,
  type SketchSolverBackend,
  type SolveFn,
} from '@3da/sketch';

export type RuntimeSolverState = {
  readonly ready: boolean;
  readonly backend: SketchSolverBackend;
  readonly status: 'idle' | 'solved' | 'under-constrained' | 'over-constrained' | 'failed';
  readonly dof: number | null;
  readonly conflictsCount: number;
  readonly error: string | null;
};

export type RuntimeSolverBridge = {
  readonly solver: ManagedSketchSolver;
  readonly asyncSolver: AsyncSketchSolver;
  readonly solveInput: SolveFn;
  readonly toolSolverFacade: ToolSolverFacade;
  readonly getState: () => RuntimeSolverState;
  readonly subscribe: (listener: () => void) => Unsubscribe;
  readonly recompute: () => void;
};

function statesEqual(a: RuntimeSolverState, b: RuntimeSolverState): boolean {
  return (
    a.ready === b.ready &&
    a.backend === b.backend &&
    a.status === b.status &&
    a.dof === b.dof &&
    a.conflictsCount === b.conflictsCount &&
    a.error === b.error
  );
}

function solveResultToRuntimeState(
  result: SketchSolveResult,
  backend: SketchSolverBackend,
): RuntimeSolverState {
  if (!result.ok) {
    return {
      ready: true,
      backend,
      status: 'failed',
      dof: result.dof,
      conflictsCount: result.conflicts.length,
      error: result.error ?? 'Sketch solve failed',
    };
  }
  const status =
    result.conflicts.length > 0
      ? 'over-constrained'
      : result.dof === 0
        ? 'solved'
        : 'under-constrained';
  return {
    ready: true,
    backend,
    status,
    dof: result.dof,
    conflictsCount: result.conflicts.length,
    error: null,
  };
}

function evaluateActiveSketch(
  store: DocumentStore,
  solver: ManagedSketchSolver,
  backend: SketchSolverBackend,
): RuntimeSolverState {
  if (!solver.isReady()) {
    return { ready: false, backend, status: 'idle', dof: null, conflictsCount: 0, error: null };
  }
  const doc = store.getDocument();
  const sketch =
    doc.activeSketchId !== null ? (getSketchNode(doc, doc.activeSketchId) ?? null) : null;
  if (!sketch || Object.keys(sketch.entities).length === 0) {
    return { ready: true, backend, status: 'idle', dof: 0, conflictsCount: 0, error: null };
  }
  return solveResultToRuntimeState(solver.solve(sketch), backend);
}

function triggerLazyLoad(solver: ManagedSketchSolver | LazyManagedSketchSolver): void {
  if ('ensureLoaded' in solver) {
    void solver.ensureLoaded();
  }
}

/** Wires the real planegcs ManagedSketchSolver and async adapter to the document store. */
export function createRuntimeSolverBridge(
  store: DocumentStore,
  solverOverride?: ManagedSketchSolver,
): RuntimeSolverBridge {
  const solver: ManagedSketchSolver | LazyManagedSketchSolver =
    solverOverride ??
    createLazyManagedPlanegcsSolver({ deferLoad: isFeatureEnabled('solverWorker') });
  const asyncSolver = createAsyncSketchSolver({ syncSolver: solver });
  let state: RuntimeSolverState = evaluateActiveSketch(store, solver, asyncSolver.getBackend());
  const listeners = new Set<() => void>();
  let evalSeq = 0;

  const publish = (next: RuntimeSolverState): void => {
    if (statesEqual(state, next)) return;
    state = next;
    for (const listener of [...listeners]) listener();
  };

  const recomputeSync = (): void => {
    publish(evaluateActiveSketch(store, solver, asyncSolver.getBackend()));
  };

  const recompute = (): void => {
    const seq = ++evalSeq;
    const backend = asyncSolver.getBackend();
    if (!isFeatureEnabled('solverWorker') || backend !== 'worker' || !asyncSolver.isReady()) {
      recomputeSync();
      return;
    }
    const doc = store.getDocument();
    const sketch =
      doc.activeSketchId !== null ? (getSketchNode(doc, doc.activeSketchId) ?? null) : null;
    if (!sketch || Object.keys(sketch.entities).length === 0) {
      publish({ ready: true, backend, status: 'idle', dof: 0, conflictsCount: 0, error: null });
      return;
    }
    triggerLazyLoad(solver);
    void asyncSolver
      .solveAsync(sketch, { lane: 'commit' })
      .then((res) => {
        if (seq === evalSeq) publish(solveResultToRuntimeState(res, asyncSolver.getBackend()));
      })
      .catch((err: unknown) => {
        if (seq === evalSeq && !isSketchSolveSupersededError(err)) recomputeSync();
      });
  };

  solver.subscribeReady(recompute);
  void asyncSolver.ready.then(() => {
    if (asyncSolver.getBackend() !== 'worker') {
      triggerLazyLoad(solver);
    }
    recompute();
  });
  store.subscribe(recompute);

  return {
    solver,
    asyncSolver,
    solveInput: toSolveFn(solver),
    toolSolverFacade: createToolSolverFacade(solver, () => store.getDocument()),
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    recompute,
  };
}
