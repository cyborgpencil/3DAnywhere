import { isFeatureEnabled } from '@3da/core';
import type { SketchSolverWorkerInitOptions } from './solverWorkerProtocol';
import type {
  AsyncSketchSolveOptions,
  AsyncSketchSolver,
  ManagedSketchSolver,
  SketchSolveInput,
  SketchSolveResult,
  SketchSolver,
  SketchSolverBackend,
  SolverWorkerLike,
} from './types';

type EnsureLoadedSolver = ManagedSketchSolver & {
  readonly ensureLoaded?: (() => Promise<void>) | undefined;
};

function isManagedSolver(solver: SketchSolver | ManagedSketchSolver): solver is EnsureLoadedSolver {
  return (
    'ready' in solver && typeof (solver as Partial<ManagedSketchSolver>).ready?.then === 'function'
  );
}

/** Wraps a synchronous SketchSolver/ManagedSketchSolver behind the AsyncSketchSolver interface. */
export function createMainThreadAsyncSketchSolver(
  syncSolver: SketchSolver | ManagedSketchSolver,
  backend: SketchSolverBackend = 'main-thread',
): AsyncSketchSolver {
  const state = { disposed: false };
  if (isManagedSolver(syncSolver)) {
    void syncSolver.ensureLoaded?.();
  }
  const ready = isManagedSolver(syncSolver) ? syncSolver.ready : Promise.resolve();
  return {
    ready,
    isReady: () => (isManagedSolver(syncSolver) ? syncSolver.isReady() : true),
    getBackend: () => backend,
    solveAsync: (input: SketchSolveInput): Promise<SketchSolveResult> => {
      if (state.disposed) {
        return Promise.reject(new Error('AsyncSketchSolver has been disposed.'));
      }
      if (!isManagedSolver(syncSolver) || syncSolver.isReady()) {
        try {
          return Promise.resolve(syncSolver.solve(input));
        } catch (err: unknown) {
          return Promise.reject(err instanceof Error ? err : new Error(String(err)));
        }
      }
      return ready.then(() => {
        if (state.disposed) {
          throw new Error('AsyncSketchSolver has been disposed.');
        }
        return syncSolver.solve(input);
      });
    },
    cancelPendingDrag: () => {
      // Main-thread synchronous solves do not queue background drag messages.
    },
    dispose: () => {
      state.disposed = true;
    },
  };
}

export type AsyncSketchSolverOptions = {
  readonly syncSolver: SketchSolver | ManagedSketchSolver;
  readonly useWorker?: boolean | undefined;
  readonly workerFactory?: (() => SolverWorkerLike) | undefined;
  readonly solverOptions?: SketchSolverWorkerInitOptions | undefined;
  readonly initTimeoutMs?: number | undefined;
};

/**
 * Adapter that selects the planegcs Web Worker when `solverWorker` (or `useWorker`) is enabled,
 * falling back cleanly to the main-thread solver without blocking existing synchronous callers.
 */
export function createAsyncSketchSolver(options: AsyncSketchSolverOptions): AsyncSketchSolver {
  const wantWorker = options.useWorker ?? isFeatureEnabled('solverWorker');
  if (!wantWorker) {
    return createMainThreadAsyncSketchSolver(options.syncSolver, 'main-thread');
  }

  let delegate: AsyncSketchSolver | null = null;
  let disposed = false;
  let fallbackDelegate: AsyncSketchSolver | null = null;
  let workerReady = false;

  const ensureFallback = (): AsyncSketchSolver => {
    if (!fallbackDelegate) {
      fallbackDelegate = createMainThreadAsyncSketchSolver(
        options.syncSolver,
        'main-thread-fallback',
      );
    }
    return fallbackDelegate;
  };

  const ready = import('./planegcsWorkerClient')
    .then(async ({ createWorkerAsyncSketchSolver }) => {
      if (disposed) return;
      const client = createWorkerAsyncSketchSolver({
        fallbackSolver: options.syncSolver,
        workerFactory: options.workerFactory,
        solverOptions: options.solverOptions,
        initTimeoutMs: options.initTimeoutMs,
      });
      delegate = client;
      await client.ready;
      workerReady = true;
    })
    .catch(async () => {
      const fb = ensureFallback();
      delegate = fb;
      await fb.ready;
      workerReady = true;
    });

  return {
    ready,
    isReady: () => workerReady && (delegate?.isReady() ?? true),
    getBackend: () => delegate?.getBackend() ?? 'main-thread',
    solveAsync: (
      input: SketchSolveInput,
      solveOptions?: AsyncSketchSolveOptions,
    ): Promise<SketchSolveResult> => {
      if (disposed) {
        return Promise.reject(new Error('AsyncSketchSolver has been disposed.'));
      }
      if (workerReady && delegate) {
        return delegate.solveAsync(input, solveOptions);
      }
      return ready.then(() => {
        if (disposed) {
          throw new Error('AsyncSketchSolver has been disposed.');
        }
        return (delegate ?? ensureFallback()).solveAsync(input, solveOptions);
      });
    },
    cancelPendingDrag: () => {
      delegate?.cancelPendingDrag();
    },
    dispose: () => {
      disposed = true;
      delegate?.dispose();
      fallbackDelegate?.dispose();
    },
  };
}
