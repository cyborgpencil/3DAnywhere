import {
  SketchSolveSupersededError,
  toSerializableSolverOptions,
  type SketchSolverWorkerInitOptions,
  type SketchSolverWorkerRequest,
  type SketchSolverWorkerResponse,
} from './solverWorkerProtocol';
import type {
  AsyncSketchSolveOptions,
  AsyncSketchSolver,
  SketchSolveInput,
  SketchSolveResult,
  SketchSolver,
  SketchSolverBackend,
  SolverWorkerLike,
  SolverWorkerMessageEvent,
} from './types';

type PendingSolve = {
  readonly id: number;
  readonly input: SketchSolveInput;
  readonly resolve: (result: SketchSolveResult) => void;
  readonly reject: (error: unknown) => void;
};

export type WorkerAsyncSketchSolverOptions = {
  readonly fallbackSolver: SketchSolver;
  readonly workerFactory?: (() => SolverWorkerLike) | undefined;
  readonly solverOptions?: SketchSolverWorkerInitOptions | undefined;
};

type ClientState = {
  readonly options: WorkerAsyncSketchSolverOptions;
  backend: SketchSolverBackend;
  workerReady: boolean;
  disposed: boolean;
  nextId: number;
  activeReq: PendingSolve | null;
  queuedDrag: PendingSolve | null;
  readonly queuedCommits: PendingSolve[];
  worker: SolverWorkerLike | null;
  readonly ready: Promise<void>;
  readonly markReady: () => void;
  onMessage: (event: SolverWorkerMessageEvent) => void;
  onError: () => void;
};

/** Spawns the Vite-bundled planegcs ES module Web Worker. */
export function createPlanegcsWorker(): Worker {
  return new Worker(new URL('./planegcs-worker/planegcsSolver.worker.ts', import.meta.url), {
    type: 'module',
    name: '3da-planegcs-solver',
  });
}

function tryCreateWorker(options: WorkerAsyncSketchSolverOptions): SolverWorkerLike | null {
  try {
    if (options.workerFactory) {
      return options.workerFactory();
    }
    if (typeof Worker !== 'undefined') {
      return createPlanegcsWorker();
    }
    return null;
  } catch {
    return null;
  }
}

function solveAllWithFallback(
  requests: readonly (PendingSolve | null)[],
  fallbackSolver: SketchSolver,
): void {
  for (const req of requests) {
    if (!req) continue;
    try {
      req.resolve(fallbackSolver.solve(req.input));
    } catch (err: unknown) {
      req.reject(err);
    }
  }
}

function drainPending(state: ClientState): (PendingSolve | null)[] {
  const pending: (PendingSolve | null)[] = [
    state.activeReq,
    ...state.queuedCommits.splice(0, state.queuedCommits.length),
    state.queuedDrag,
  ];
  state.activeReq = null;
  state.queuedDrag = null;
  return pending;
}

function detachWorker(state: ClientState): void {
  const current = state.worker;
  state.worker = null;
  if (!current) return;
  current.removeEventListener('message', state.onMessage);
  current.removeEventListener('error', state.onError);
  try {
    current.terminate();
  } catch {
    // ignore termination failure on already-closed workers
  }
}

function pumpNext(state: ClientState): void {
  if (state.disposed || state.backend !== 'worker' || !state.worker || state.activeReq) {
    return;
  }
  const next = state.queuedCommits.shift() ?? state.queuedDrag;
  if (!next) return;
  if (next === state.queuedDrag) {
    state.queuedDrag = null;
  }
  state.activeReq = next;
  const msg: SketchSolverWorkerRequest = { type: 'solve', id: next.id, input: next.input };
  state.worker.postMessage(msg);
}

function activateFallback(state: ClientState): void {
  if (state.disposed || state.backend === 'main-thread-fallback') {
    state.markReady();
    return;
  }
  state.backend = 'main-thread-fallback';
  detachWorker(state);
  solveAllWithFallback(drainPending(state), state.options.fallbackSolver);
  state.markReady();
}

function handleWorkerMessage(
  state: ClientState,
  data: SketchSolverWorkerResponse | undefined,
): void {
  if (!data || state.disposed) return;
  if (data.type === 'ready') {
    state.markReady();
    pumpNext(state);
    return;
  }
  if (data.type === 'init-error') {
    activateFallback(state);
    return;
  }
  const current = state.activeReq;
  if (!current || current.id !== data.id) {
    return;
  }
  state.activeReq = null;
  if (data.type === 'result') {
    current.resolve(data.result);
  } else {
    current.reject(new Error(data.error));
  }
  pumpNext(state);
}

function createInitialClientState(options: WorkerAsyncSketchSolverOptions): ClientState {
  let resolveReady!: () => void;
  const ready = new Promise<void>((resolve) => {
    resolveReady = resolve;
  });
  const state: ClientState = {
    options,
    backend: 'worker',
    workerReady: false,
    disposed: false,
    nextId: 1,
    activeReq: null,
    queuedDrag: null,
    queuedCommits: [],
    worker: null,
    ready,
    markReady: () => {
      state.workerReady = true;
      resolveReady();
    },
    onMessage: (event) => {
      handleWorkerMessage(state, event.data as SketchSolverWorkerResponse | undefined);
    },
    onError: () => {
      activateFallback(state);
    },
  };
  return state;
}

/** Creates an AsyncSketchSolver backed by the planegcs Web Worker with sync fallback. */
export function createWorkerAsyncSketchSolver(
  options: WorkerAsyncSketchSolverOptions,
): AsyncSketchSolver {
  const state = createInitialClientState(options);
  state.worker = tryCreateWorker(options);
  if (!state.worker) {
    activateFallback(state);
  } else {
    state.worker.addEventListener('message', state.onMessage);
    state.worker.addEventListener('error', state.onError);
    state.worker.postMessage({
      type: 'init',
      options: toSerializableSolverOptions(options.solverOptions),
    } satisfies SketchSolverWorkerRequest);
  }

  return {
    ready: state.ready,
    isReady: () => state.workerReady,
    getBackend: () => state.backend,
    solveAsync: (input, solveOptions?: AsyncSketchSolveOptions): Promise<SketchSolveResult> => {
      if (state.disposed) {
        return Promise.reject(new Error('AsyncSketchSolver has been disposed.'));
      }
      if (state.backend === 'main-thread-fallback') {
        try {
          return Promise.resolve(options.fallbackSolver.solve(input));
        } catch (err: unknown) {
          return Promise.reject(err instanceof Error ? err : new Error(String(err)));
        }
      }
      return new Promise<SketchSolveResult>((resolve, reject) => {
        const req: PendingSolve = { id: state.nextId++, input, resolve, reject };
        if (solveOptions?.lane === 'drag') {
          state.queuedDrag?.reject(new SketchSolveSupersededError());
          state.queuedDrag = req;
        } else {
          state.queuedCommits.push(req);
        }
        pumpNext(state);
      });
    },
    cancelPendingDrag: () => {
      const dropped = state.queuedDrag;
      if (!dropped) return;
      state.queuedDrag = null;
      dropped.reject(new SketchSolveSupersededError());
    },
    dispose: () => {
      if (state.disposed) return;
      state.disposed = true;
      if (state.worker) {
        try {
          state.worker.postMessage({ type: 'dispose' } satisfies SketchSolverWorkerRequest);
        } catch {
          // ignore
        }
      }
      detachWorker(state);
      for (const req of drainPending(state)) {
        req?.reject(new Error('AsyncSketchSolver has been disposed.'));
      }
      state.markReady();
    },
  };
}
