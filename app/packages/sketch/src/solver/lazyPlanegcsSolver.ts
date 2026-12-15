import type { SketchNode } from '@3da/core';
import { createFakeSolver } from './fakeSolver';
import type {
  ManagedSketchSolver,
  PlanegcsSolverOptions,
  SketchSolveInput,
  SketchSolveResult,
} from './types';

export type LazyPlanegcsSolverOptions = PlanegcsSolverOptions & {
  readonly deferLoad?: boolean | undefined;
  readonly loader?: ((options?: PlanegcsSolverOptions) => Promise<ManagedSketchSolver>) | undefined;
};

export type LazyManagedSketchSolver = ManagedSketchSolver & {
  readonly ensureLoaded: () => Promise<void>;
};

async function defaultLoadPlanegcsSolver(
  options?: PlanegcsSolverOptions,
): Promise<ManagedSketchSolver> {
  const { createManagedPlanegcsSolver } = await import('./planegcsSolver');
  return createManagedPlanegcsSolver(options);
}

/**
 * Lazy wrapper around `createManagedPlanegcsSolver` so main-thread planegcs JS/WASM
 * stays out of the startup entry graph when `solverWorker` is active.
 */
export function createLazyManagedPlanegcsSolver(
  options?: LazyPlanegcsSolverOptions,
): LazyManagedSketchSolver {
  const fallback = createFakeSolver();
  const listeners = new Set<() => void>();
  let realSolver: ManagedSketchSolver | null = null;
  let loadPromise: Promise<void> | null = null;
  let unsubReal: (() => void) | null = null;
  let disposed = false;
  const isDisposed = (): boolean => disposed;

  let resolveReady: () => void = () => undefined;
  const ready = new Promise<void>((resolve) => {
    resolveReady = resolve;
  });

  const notifyListeners = (): void => {
    for (const listener of [...listeners]) listener();
  };

  const loadImpl = options?.loader ?? defaultLoadPlanegcsSolver;

  const ensureLoaded = (): Promise<void> => {
    if (loadPromise) return loadPromise;
    loadPromise = (async () => {
      try {
        const solver = await loadImpl(options);
        if (isDisposed()) {
          solver.dispose();
          resolveReady();
          return;
        }
        realSolver = solver;
        unsubReal = solver.subscribeReady(notifyListeners);
        await solver.ready;
        if (!isDisposed()) notifyListeners();
      } catch {
        // Keep FakeSolver fallback operational if dynamic chunk load fails.
      } finally {
        resolveReady();
      }
    })();
    return loadPromise;
  };

  if (options?.deferLoad !== true) {
    void ensureLoaded();
  }

  return {
    ready,
    ensureLoaded,
    isReady: () => realSolver?.isReady() ?? false,
    subscribeReady: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    solve: (input: SketchSolveInput | SketchNode): SketchSolveResult => {
      if (realSolver?.isReady()) {
        return realSolver.solve(input);
      }
      if (!isDisposed()) void ensureLoaded();
      return fallback.solve(input);
    },
    dispose: () => {
      disposed = true;
      unsubReal?.();
      unsubReal = null;
      realSolver?.dispose();
      realSolver = null;
      listeners.clear();
      resolveReady();
    },
  };
}
