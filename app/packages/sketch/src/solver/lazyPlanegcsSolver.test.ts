import { describe, expect, it, vi } from 'vitest';
import { createLazyManagedPlanegcsSolver } from './lazyPlanegcsSolver';
import type { ManagedSketchSolver, SketchSolveInput, SketchSolveResult } from './types';

const EMPTY_INPUT: SketchSolveInput = {
  entities: {},
  constraints: {},
  dimensions: {},
};

function makeMockDelegate(): {
  readonly solver: ManagedSketchSolver;
  readonly solveSpy: ReturnType<typeof vi.fn>;
  readonly disposeSpy: ReturnType<typeof vi.fn>;
} {
  const solved: SketchSolveResult = {
    status: 'solved',
    ok: true,
    dof: 0,
    positions: {},
    conflicts: [],
    redundantIds: [],
  };
  const solveSpy = vi.fn(() => solved);
  const disposeSpy = vi.fn();
  const solver: ManagedSketchSolver = {
    ready: Promise.resolve(),
    isReady: () => true,
    subscribeReady: () => () => undefined,
    solve: solveSpy,
    dispose: disposeSpy,
  };
  return { solver, solveSpy, disposeSpy };
}

describe('createLazyManagedPlanegcsSolver', () => {
  it('defers loader invocation until ensureLoaded and serves FakeSolver synchronously before load', async () => {
    const delegate = makeMockDelegate();
    const loader = vi.fn(() => Promise.resolve(delegate.solver));
    const solver = createLazyManagedPlanegcsSolver({ deferLoad: true, loader });

    expect(loader).not.toHaveBeenCalled();
    expect(solver.isReady()).toBe(false);

    // Concurrent ensureLoaded calls share a single dynamic load.
    await Promise.all([solver.ensureLoaded(), solver.ensureLoaded()]);
    expect(loader).toHaveBeenCalledTimes(1);
    expect(solver.isReady()).toBe(true);

    const result = solver.solve(EMPTY_INPUT);
    expect(result.ok).toBe(true);
    expect(delegate.solveSpy).toHaveBeenCalledTimes(1);

    solver.dispose();
    expect(delegate.disposeSpy).toHaveBeenCalledTimes(1);
  });

  it('uses FakeSolver synchronously on first solve before loader settles, then switches to loaded delegate', async () => {
    const delegate = makeMockDelegate();
    let releaseLoader!: (s: ManagedSketchSolver) => void;
    const loader = vi.fn(
      () =>
        new Promise<ManagedSketchSolver>((resolve) => {
          releaseLoader = resolve;
        }),
    );
    const solver = createLazyManagedPlanegcsSolver({ deferLoad: true, loader });
    const readyListener = vi.fn();
    const unsub = solver.subscribeReady(readyListener);

    const earlyResult = solver.solve(EMPTY_INPUT);
    expect(earlyResult.ok).toBe(true);
    expect(delegate.solveSpy).not.toHaveBeenCalled();
    expect(loader).toHaveBeenCalledTimes(1);

    releaseLoader(delegate.solver);
    await solver.ready;

    expect(solver.isReady()).toBe(true);
    expect(readyListener).toHaveBeenCalled();

    solver.solve(EMPTY_INPUT);
    expect(delegate.solveSpy).toHaveBeenCalledTimes(1);

    unsub();
    solver.dispose();
  });

  it('disposes delegate cleanly when disposed before deferred load finishes', async () => {
    const delegate = makeMockDelegate();
    let releaseLoader!: (s: ManagedSketchSolver) => void;
    const loader = vi.fn(
      () =>
        new Promise<ManagedSketchSolver>((resolve) => {
          releaseLoader = resolve;
        }),
    );
    const solver = createLazyManagedPlanegcsSolver({ deferLoad: true, loader });

    const loadPromise = solver.ensureLoaded();
    solver.dispose();
    releaseLoader(delegate.solver);
    await loadPromise;

    expect(solver.isReady()).toBe(false);
    expect(delegate.disposeSpy).toHaveBeenCalledTimes(1);
  });
});
