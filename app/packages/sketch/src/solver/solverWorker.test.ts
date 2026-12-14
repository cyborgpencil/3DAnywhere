import { MessageChannel } from 'node:worker_threads';
import {
  setFeatureFlagOverride,
  resetFeatureFlags,
  type SketchConstraint,
  type SketchDimension,
  type SketchEntity,
} from '@3da/core';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createFakeSolver } from './fakeSolver';
import { initPlanegcsSolver } from './planegcsSolver';
import { createAsyncSketchSolver } from './asyncSolverAdapter';
import { createWorkerAsyncSketchSolver } from './planegcsWorkerClient';
import {
  SketchSolveSupersededError,
  createPlanegcsWorkerMessageHandler,
  isSketchSolveSupersededError,
  type SketchSolverWorkerRequest,
} from './solverWorkerProtocol';
import type {
  PlanegcsSketchSolver,
  SketchSolveInput,
  SketchSolver,
  SolverWorkerErrorEvent,
  SolverWorkerLike,
  SolverWorkerMessageEvent,
} from './types';

function createChannelWorker(options?: { readonly failInit?: boolean }): SolverWorkerLike {
  const channel = new MessageChannel();
  const handle = createPlanegcsWorkerMessageHandler(
    (response) => {
      channel.port2.postMessage(response);
    },
    options?.failInit
      ? () => Promise.reject(new Error('Simulated WASM init failure'))
      : (solverOpts) => initPlanegcsSolver({ ...solverOpts, useDefaultLocateFile: true }),
  );
  channel.port2.on('message', (msg: SketchSolverWorkerRequest) => {
    handle(msg);
  });

  const msgMap = new Map<(event: SolverWorkerMessageEvent) => void, (data: unknown) => void>();
  return {
    postMessage: (message) => {
      channel.port1.postMessage(message);
    },
    terminate: () => {
      channel.port1.close();
      channel.port2.close();
    },
    addEventListener: (
      type: 'message' | 'error',
      listener:
        ((event: SolverWorkerMessageEvent) => void) | ((event: SolverWorkerErrorEvent) => void),
    ) => {
      if (type !== 'message') return;
      const fn = listener as (event: SolverWorkerMessageEvent) => void;
      const wrapped = (data: unknown): void => {
        fn({ data });
      };
      msgMap.set(fn, wrapped);
      channel.port1.on('message', wrapped);
    },
    removeEventListener: (
      type: 'message' | 'error',
      listener:
        ((event: SolverWorkerMessageEvent) => void) | ((event: SolverWorkerErrorEvent) => void),
    ) => {
      if (type !== 'message') return;
      const fn = listener as (event: SolverWorkerMessageEvent) => void;
      const wrapped = msgMap.get(fn);
      if (wrapped) {
        msgMap.delete(fn);
        channel.port1.off('message', wrapped);
      }
    },
  };
}

function makeSampleSketch(options?: { readonly overConstrained?: boolean }): SketchSolveInput {
  const entities: Record<string, SketchEntity> = {
    p0: { id: 'p0', kind: 'point', xMm: 0, yMm: 0, construction: false },
    p1: { id: 'p1', kind: 'point', xMm: 62, yMm: 3, construction: false },
    p2: { id: 'p2', kind: 'point', xMm: 58, yMm: 42, construction: false },
    p3: { id: 'p3', kind: 'point', xMm: -2, yMm: 39, construction: false },
    bottom: {
      id: 'bottom',
      kind: 'line',
      startPointId: 'p0',
      endPointId: 'p1',
      construction: false,
    },
    right: { id: 'right', kind: 'line', startPointId: 'p1', endPointId: 'p2', construction: false },
    top: { id: 'top', kind: 'line', startPointId: 'p2', endPointId: 'p3', construction: false },
    left: { id: 'left', kind: 'line', startPointId: 'p3', endPointId: 'p0', construction: false },
    cc: { id: 'cc', kind: 'point', xMm: 15, yMm: 15, construction: false },
    hole: { id: 'hole', kind: 'circle', centerPointId: 'cc', diameterMm: 10, construction: false },
  };
  const constraints: Record<string, SketchConstraint> = {
    fix0: { id: 'fix0', kind: 'fix', entityIds: ['p0'] },
    fixc: { id: 'fixc', kind: 'fix', entityIds: ['cc'] },
    hBottom: { id: 'hBottom', kind: 'horizontal', entityIds: ['bottom'] },
    vRight: { id: 'vRight', kind: 'vertical', entityIds: ['right'] },
    hTop: { id: 'hTop', kind: 'horizontal', entityIds: ['top'] },
    vLeft: { id: 'vLeft', kind: 'vertical', entityIds: ['left'] },
  };
  const dimensions: Record<string, SketchDimension> = {
    dWidth: {
      id: 'dWidth',
      kind: 'length',
      entityIds: ['bottom'],
      value: 60,
      locked: true,
      reference: false,
      labelOffsetMm: { x: 0, y: 0 },
    },
    dCir: {
      id: 'dCir',
      kind: 'diameter',
      entityIds: ['hole'],
      value: 12,
      locked: true,
      reference: false,
      labelOffsetMm: { x: 0, y: 0 },
    },
    ...(options?.overConstrained
      ? {
          dWidthDup: {
            id: 'dWidthDup',
            kind: 'length',
            entityIds: ['top'],
            value: 75,
            locked: true,
            reference: false,
            labelOffsetMm: { x: 0, y: 0 },
          } satisfies SketchDimension,
        }
      : {}),
  };
  return { entities, constraints, dimensions };
}

describe('C36 sketch solver worker & main-thread parity', () => {
  let syncSolver: PlanegcsSketchSolver;

  beforeAll(async () => {
    syncSolver = await initPlanegcsSolver({ useDefaultLocateFile: true });
  });

  afterEach(() => {
    resetFeatureFlags();
  });

  afterAll(() => {
    syncSolver.dispose();
  });

  it('matches main-thread planegcs solve results identically across plain, drag, blocked, and over-constrained inputs', async () => {
    const asyncSolver = createAsyncSketchSolver({
      syncSolver,
      useWorker: true,
      workerFactory: () => createChannelWorker(),
    });
    await asyncSolver.ready;
    expect(asyncSolver.isReady()).toBe(true);
    expect(asyncSolver.getBackend()).toBe('worker');

    const base = makeSampleSketch();
    const freeDrag: SketchSolveInput = {
      ...base,
      dragTarget: { pointId: 'p2', targetMm: { x: 65, y: 55 } },
    };
    const blockedDrag: SketchSolveInput = {
      ...base,
      dragTarget: { pointId: 'p1', targetMm: { x: 95, y: 0 } },
    };
    const overConstrained = makeSampleSketch({ overConstrained: true });

    for (const sample of [base, freeDrag, blockedDrag, overConstrained]) {
      const expected = syncSolver.solve(sample);
      const actual = await asyncSolver.solveAsync(sample, { lane: 'commit' });
      expect(actual).toEqual(expected);
    }

    asyncSolver.dispose();
  });

  it('coalesces queued drag solves (latest-wins) without dropping commit solves', async () => {
    const seenIds: number[] = [];
    const deferredPosts: (() => void)[] = [];
    const msgListeners = new Set<(event: SolverWorkerMessageEvent) => void>();

    const mockWorker: SolverWorkerLike = {
      postMessage: (raw) => {
        const msg = raw as SketchSolverWorkerRequest;
        if (msg.type === 'init') {
          queueMicrotask(() => {
            for (const fn of msgListeners) fn({ data: { type: 'ready' } });
          });
          return;
        }
        if (msg.type === 'solve') {
          seenIds.push(msg.id);
          const xTarget = msg.input.dragTarget?.targetMm.x ?? 0;
          deferredPosts.push(() => {
            const res = syncSolver.solve(msg.input);
            for (const fn of msgListeners) {
              fn({
                data: {
                  type: 'result',
                  id: msg.id,
                  result: { ...res, reachedMm: { x: xTarget, y: 0 } },
                },
              });
            }
          });
        }
      },
      terminate: () => {},
      addEventListener: ((
        type: 'message' | 'error',
        fn: (ev: SolverWorkerMessageEvent) => void,
      ) => {
        if (type === 'message') msgListeners.add(fn);
      }) as SolverWorkerLike['addEventListener'],
      removeEventListener: ((
        type: 'message' | 'error',
        fn: (ev: SolverWorkerMessageEvent) => void,
      ) => {
        if (type === 'message') msgListeners.delete(fn);
      }) as SolverWorkerLike['removeEventListener'],
    };

    const client = createWorkerAsyncSketchSolver({
      fallbackSolver: syncSolver,
      workerFactory: () => mockWorker,
    });
    await client.ready;

    const base = makeSampleSketch();
    const p1 = client.solveAsync(
      { ...base, dragTarget: { pointId: 'p2', targetMm: { x: 10, y: 0 } } },
      { lane: 'drag' },
    );
    const p2 = client.solveAsync(
      { ...base, dragTarget: { pointId: 'p2', targetMm: { x: 20, y: 0 } } },
      { lane: 'drag' },
    );
    const p3 = client.solveAsync(
      { ...base, dragTarget: { pointId: 'p2', targetMm: { x: 30, y: 0 } } },
      { lane: 'drag' },
    );
    const pCommit = client.solveAsync(
      { ...base, dragTarget: { pointId: 'p2', targetMm: { x: 40, y: 0 } } },
      { lane: 'commit' },
    );

    await expect(p2).rejects.toSatisfy(isSketchSolveSupersededError);
    // Flush the 3 dispatched solves (p1 active drag, then pCommit priority, then latest drag p3).
    for (let i = 0; i < 4; i += 1) {
      deferredPosts.shift()?.();
      await Promise.resolve();
    }
    expect((await p1).reachedMm?.x).toBe(10);
    expect((await pCommit).reachedMm?.x).toBe(40);
    expect((await p3).reachedMm?.x).toBe(30);
    expect(seenIds).toEqual([1, 4, 3]);

    // cancelPendingDrag supersedes any queued drag frame while keeping future commits intact.
    const active = client.solveAsync(base, { lane: 'commit' });
    const queued = client.solveAsync(base, { lane: 'drag' });
    client.cancelPendingDrag();
    await expect(queued).rejects.toBeInstanceOf(SketchSolveSupersededError);
    deferredPosts.shift()?.();
    await expect(active).resolves.toMatchObject({ ok: true });
    client.dispose();
  });

  it('defaults to worker backend when solverWorker=true, disables via override, and falls back on failures or timeout', async () => {
    const fakeFallback: SketchSolver = createFakeSolver();

    // Default flag ON -> worker backend via workerFactory
    let factoryCalls = 0;
    const defaultAdapter = createAsyncSketchSolver({
      syncSolver: fakeFallback,
      workerFactory: () => {
        factoryCalls += 1;
        return createChannelWorker();
      },
    });
    await defaultAdapter.ready;
    expect(defaultAdapter.getBackend()).toBe('worker');
    expect(factoryCalls).toBe(1);
    expect((await defaultAdapter.solveAsync(makeSampleSketch())).ok).toBe(true);
    defaultAdapter.dispose();

    // Explicit flag OFF -> main-thread adapter, never calls workerFactory
    setFeatureFlagOverride('solverWorker', false);
    let offCalls = 0;
    const offAdapter = createAsyncSketchSolver({
      syncSolver: fakeFallback,
      workerFactory: () => {
        offCalls += 1;
        return createChannelWorker();
      },
    });
    await offAdapter.ready;
    expect(offAdapter.getBackend()).toBe('main-thread');
    expect(offCalls).toBe(0);
    expect((await offAdapter.solveAsync(makeSampleSketch())).ok).toBe(true);
    offAdapter.dispose();
    resetFeatureFlags();

    // Flag ON + worker init-error -> main-thread-fallback
    const fallbackAdapter = createAsyncSketchSolver({
      syncSolver: fakeFallback,
      workerFactory: () => createChannelWorker({ failInit: true }),
    });
    await fallbackAdapter.ready;
    expect(fallbackAdapter.getBackend()).toBe('main-thread-fallback');
    expect((await fallbackAdapter.solveAsync(makeSampleSketch())).ok).toBe(true);
    fallbackAdapter.dispose();

    // postMessage throwing on init -> main-thread-fallback
    const throwingInitWorker: SolverWorkerLike = {
      postMessage: () => {
        throw new Error('postMessage failed');
      },
      terminate: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    const throwInitAdapter = createWorkerAsyncSketchSolver({
      fallbackSolver: fakeFallback,
      workerFactory: () => throwingInitWorker,
    });
    await throwInitAdapter.ready;
    expect(throwInitAdapter.getBackend()).toBe('main-thread-fallback');
    expect((await throwInitAdapter.solveAsync(makeSampleSketch())).ok).toBe(true);
    throwInitAdapter.dispose();

    // postMessage throwing on solve -> resolves pending solve via fallback without deadlock
    let solveCallCount = 0;
    const throwSolveListeners = new Set<(ev: SolverWorkerMessageEvent) => void>();
    const throwSolveWorker: SolverWorkerLike = {
      postMessage: (raw) => {
        const msg = raw as SketchSolverWorkerRequest;
        if (msg.type === 'init') {
          queueMicrotask(() => {
            for (const fn of throwSolveListeners) fn({ data: { type: 'ready' } });
          });
          return;
        }
        solveCallCount += 1;
        throw new Error('Clone failed during solve');
      },
      terminate: () => {},
      addEventListener: ((
        type: 'message' | 'error',
        fn: (ev: SolverWorkerMessageEvent) => void,
      ) => {
        if (type === 'message') throwSolveListeners.add(fn);
      }) as SolverWorkerLike['addEventListener'],
      removeEventListener: ((
        type: 'message' | 'error',
        fn: (ev: SolverWorkerMessageEvent) => void,
      ) => {
        if (type === 'message') throwSolveListeners.delete(fn);
      }) as SolverWorkerLike['removeEventListener'],
    };
    const throwSolveClient = createWorkerAsyncSketchSolver({
      fallbackSolver: fakeFallback,
      workerFactory: () => throwSolveWorker,
    });
    await throwSolveClient.ready;
    expect((await throwSolveClient.solveAsync(makeSampleSketch())).ok).toBe(true);
    expect(solveCallCount).toBe(1);
    expect(throwSolveClient.getBackend()).toBe('main-thread-fallback');
    throwSolveClient.dispose();

    // initTimeoutMs expiry -> automatic fallback without hanging
    const silentWorker: SolverWorkerLike = {
      postMessage: () => {},
      terminate: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    const timeoutClient = createWorkerAsyncSketchSolver({
      fallbackSolver: fakeFallback,
      workerFactory: () => silentWorker,
      initTimeoutMs: 20,
    });
    await timeoutClient.ready;
    expect(timeoutClient.getBackend()).toBe('main-thread-fallback');
    expect((await timeoutClient.solveAsync(makeSampleSketch())).ok).toBe(true);
    timeoutClient.dispose();

    // Mid-solve worker error response recovers cleanly via fallback when fallback succeeds
    const errListeners = new Set<(ev: SolverWorkerMessageEvent) => void>();
    const errWorker: SolverWorkerLike = {
      postMessage: (raw) => {
        const msg = raw as SketchSolverWorkerRequest;
        if (msg.type === 'init') {
          queueMicrotask(() => {
            for (const fn of errListeners) fn({ data: { type: 'ready' } });
          });
        } else if (msg.type === 'solve') {
          queueMicrotask(() => {
            for (const fn of errListeners)
              fn({ data: { type: 'error', id: msg.id, error: 'WASM aborted' } });
          });
        }
      },
      terminate: () => {},
      addEventListener: ((
        type: 'message' | 'error',
        fn: (ev: SolverWorkerMessageEvent) => void,
      ) => {
        if (type === 'message') errListeners.add(fn);
      }) as SolverWorkerLike['addEventListener'],
      removeEventListener: ((
        type: 'message' | 'error',
        fn: (ev: SolverWorkerMessageEvent) => void,
      ) => {
        if (type === 'message') errListeners.delete(fn);
      }) as SolverWorkerLike['removeEventListener'],
    };
    const errClient = createWorkerAsyncSketchSolver({
      fallbackSolver: fakeFallback,
      workerFactory: () => errWorker,
    });
    await errClient.ready;
    expect((await errClient.solveAsync(makeSampleSketch())).ok).toBe(true);
    expect(errClient.getBackend()).toBe('main-thread-fallback');
    errClient.dispose();
  });
});
