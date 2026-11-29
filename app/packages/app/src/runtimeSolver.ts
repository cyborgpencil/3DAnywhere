import {
  getSketchNode,
  type DocumentStore,
  type ToolSolverFacade,
  type Unsubscribe,
} from '@3da/core';
import {
  createManagedPlanegcsSolver,
  createToolSolverFacade,
  toSolveFn,
  type ManagedSketchSolver,
  type SolveFn,
} from '@3da/sketch';

export type RuntimeSolverState = {
  readonly ready: boolean;
  readonly status: 'idle' | 'solved' | 'under-constrained' | 'over-constrained' | 'failed';
  readonly dof: number | null;
  readonly conflictsCount: number;
  readonly error: string | null;
};

export type RuntimeSolverBridge = {
  readonly solver: ManagedSketchSolver;
  readonly solveInput: SolveFn;
  readonly toolSolverFacade: ToolSolverFacade;
  readonly getState: () => RuntimeSolverState;
  readonly subscribe: (listener: () => void) => Unsubscribe;
  readonly recompute: () => void;
};

function statesEqual(a: RuntimeSolverState, b: RuntimeSolverState): boolean {
  return (
    a.ready === b.ready &&
    a.status === b.status &&
    a.dof === b.dof &&
    a.conflictsCount === b.conflictsCount &&
    a.error === b.error
  );
}

function evaluateActiveSketch(
  store: DocumentStore,
  solver: ManagedSketchSolver,
): RuntimeSolverState {
  if (!solver.isReady()) {
    return { ready: false, status: 'idle', dof: null, conflictsCount: 0, error: null };
  }
  const doc = store.getDocument();
  const sketch =
    doc.activeSketchId !== null ? (getSketchNode(doc, doc.activeSketchId) ?? null) : null;
  if (!sketch || Object.keys(sketch.entities).length === 0) {
    return { ready: true, status: 'idle', dof: 0, conflictsCount: 0, error: null };
  }
  const result = solver.solve(sketch);
  if (!result.ok) {
    return {
      ready: true,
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
    status,
    dof: result.dof,
    conflictsCount: result.conflicts.length,
    error: null,
  };
}

/** Wires the real planegcs ManagedSketchSolver to the document store and tool manager facade. */
export function createRuntimeSolverBridge(
  store: DocumentStore,
  solverOverride?: ManagedSketchSolver,
): RuntimeSolverBridge {
  const solver = solverOverride ?? createManagedPlanegcsSolver();
  let state: RuntimeSolverState = evaluateActiveSketch(store, solver);
  const listeners = new Set<() => void>();

  const recompute = (): void => {
    const next = evaluateActiveSketch(store, solver);
    if (statesEqual(state, next)) {
      return;
    }
    state = next;
    for (const listener of [...listeners]) {
      listener();
    }
  };

  solver.subscribeReady(recompute);
  store.subscribe(recompute);

  return {
    solver,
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
