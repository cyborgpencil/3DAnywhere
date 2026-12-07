import {
  collectTransferables,
  ComputeJobCancelledError,
  createCancelSignal,
  type CancelSignal,
  type ComputeWorkerLike,
  type ComputeWorkerResponse,
  type JobHandle,
  type JobLane,
  type JobProgress,
  type JobSpec,
  type JobStatus,
} from './protocol';
import { createResultCache, type ResultCache } from './resultCache';

const DEFAULT_CANCEL_TERMINATE_MS = 50;
const LANE_PRIORITY: Readonly<Record<JobLane, number>> = {
  commit: 3,
  preview: 2,
  job: 1,
};

export type WorkerRegistrationOptions = {
  readonly cancelTerminateMs?: number | undefined;
};

export type JobManagerOptions = {
  readonly cacheMaxEntries?: number | undefined;
  readonly cancelTerminateMs?: number | undefined;
};

export type JobManagerStats = {
  readonly registeredKinds: number;
  readonly activeJobs: number;
  readonly queuedJobs: number;
  readonly cacheSize: number;
};

export type JobManager = {
  readonly registerWorker: (
    kind: string,
    factory: () => ComputeWorkerLike,
    options?: WorkerRegistrationOptions,
  ) => void;
  readonly hasWorker: (kind: string) => boolean;
  readonly submit: <TIn, TOut = unknown>(spec: JobSpec<TIn>) => JobHandle<TOut>;
  readonly cancelKey: (kind: string, key: string) => void;
  readonly cancelAll: () => void;
  readonly clearCache: () => void;
  readonly getStats: () => JobManagerStats;
  readonly dispose: () => void;
};

type QueuedJob = {
  readonly id: number;
  readonly kind: string;
  readonly key: string;
  readonly lane: JobLane;
  readonly input: unknown;
  readonly inputHash: string | undefined;
  readonly onProgress: ((progress: JobProgress) => void) | undefined;
  readonly cancelSignal: CancelSignal;
  status: JobStatus;
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: unknown) => void;
};

type RunningJob = QueuedJob & {
  cancelTimer: ReturnType<typeof setTimeout> | null;
};

type KindPool = {
  readonly kind: string;
  readonly factory: () => ComputeWorkerLike;
  readonly cancelTerminateMs: number;
  worker: ComputeWorkerLike | null;
  running: RunningJob | null;
  readonly queue: QueuedJob[];
};

type ManagerState = {
  readonly cache: ResultCache<unknown>;
  readonly pools: Map<string, KindPool>;
  readonly defaultCancelTerminateMs: number;
  nextJobId: number;
  disposed: boolean;
};

function settleCancel(job: QueuedJob, status: 'cancelled' | 'superseded'): void {
  if (job.status !== 'queued' && job.status !== 'running') return;
  job.status = status;
  job.cancelSignal.cancel();
  job.reject(new ComputeJobCancelledError(status));
}

function pickNextQueuedIndex(queue: readonly QueuedJob[]): number {
  let bestIdx = -1;
  let bestPriority = -1;
  for (let i = 0; i < queue.length; i += 1) {
    const entry = queue[i];
    if (!entry) continue;
    const p = LANE_PRIORITY[entry.lane];
    if (p > bestPriority) {
      bestPriority = p;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function clearCancelTimer(job: RunningJob): void {
  if (job.cancelTimer !== null) {
    clearTimeout(job.cancelTimer);
    job.cancelTimer = null;
  }
}

function detachWorker(pool: KindPool, terminateWorker: boolean): void {
  const w = pool.worker;
  if (!w) return;
  pool.worker = null;
  w.onmessage = null;
  w.onerror = null;
  w.onmessageerror = null;
  if (terminateWorker) {
    try {
      w.terminate();
    } catch {
      // Worker may already be stopped.
    }
  }
}

function failRunningJob(state: ManagerState, pool: KindPool, message: string): void {
  const running = pool.running;
  if (!running) return;
  clearCancelTimer(running);
  pool.running = null;
  detachWorker(pool, true);
  if (running.status === 'running') {
    running.status = 'failed';
    running.reject(new Error(message));
  }
  pumpPool(state, pool);
}

function attachWorkerListeners(
  state: ManagerState,
  pool: KindPool,
  worker: ComputeWorkerLike,
): void {
  worker.onmessage = (event: MessageEvent<ComputeWorkerResponse>): void => {
    if (pool.worker !== worker) return;
    const msg = event.data;
    const running = pool.running;
    if (!running || msg.id !== running.id) return;

    if (msg.kind === 'progress') {
      if (running.status === 'running') {
        running.onProgress?.({ done: msg.done, total: msg.total, message: msg.message });
      }
      return;
    }

    clearCancelTimer(running);
    pool.running = null;

    if (
      msg.kind === 'cancelled' ||
      running.status === 'cancelled' ||
      running.status === 'superseded'
    ) {
      if (running.status === 'running') {
        running.status = 'cancelled';
        running.reject(new ComputeJobCancelledError('cancelled'));
      }
      pumpPool(state, pool);
      return;
    }

    if (msg.kind === 'error') {
      running.status = 'failed';
      running.reject(new Error(msg.message));
      pumpPool(state, pool);
      return;
    }

    if (running.inputHash !== undefined) {
      state.cache.set(running.inputHash, msg.output);
    }
    running.status = 'completed';
    running.resolve(msg.output);
    pumpPool(state, pool);
  };

  worker.onerror = (): void => {
    if (pool.worker !== worker) return;
    failRunningJob(state, pool, `Compute worker crashed (${pool.kind})`);
  };

  worker.onmessageerror = (): void => {
    if (pool.worker !== worker) return;
    failRunningJob(state, pool, `Compute worker message error (${pool.kind})`);
  };
}

function pumpPool(state: ManagerState, pool: KindPool): void {
  if (state.disposed || pool.running !== null || pool.queue.length === 0) return;

  const nextIdx = pickNextQueuedIndex(pool.queue);
  if (nextIdx < 0) return;
  const [next] = pool.queue.splice(nextIdx, 1);
  if (!next || next.status !== 'queued') {
    pumpPool(state, pool);
    return;
  }

  if (!pool.worker) {
    let created: ComputeWorkerLike;
    try {
      created = pool.factory();
    } catch (error: unknown) {
      next.status = 'failed';
      next.reject(error instanceof Error ? error : new Error(String(error)));
      pumpPool(state, pool);
      return;
    }
    pool.worker = created;
    attachWorkerListeners(state, pool, created);
  }

  const running: RunningJob = Object.assign(next, { cancelTimer: null });
  running.status = 'running';
  pool.running = running;

  try {
    pool.worker.postMessage(
      {
        kind: 'run',
        id: running.id,
        jobKind: running.kind,
        input: running.input,
        cancelBuffer: running.cancelSignal.buffer,
      },
      collectTransferables(running.input),
    );
  } catch (error: unknown) {
    pool.running = null;
    detachWorker(pool, true);
    running.status = 'failed';
    running.reject(error instanceof Error ? error : new Error(String(error)));
    pumpPool(state, pool);
  }
}

function cancelRunningJob(
  state: ManagerState,
  pool: KindPool,
  status: 'cancelled' | 'superseded',
): void {
  const running = pool.running;
  if (!running) return;
  const worker = pool.worker;

  settleCancel(running, status);

  if (worker) {
    try {
      worker.postMessage({ kind: 'cancel', id: running.id }, []);
    } catch {
      // Worker may already be closed.
    }
  }

  if (pool.cancelTerminateMs <= 0) {
    clearCancelTimer(running);
    pool.running = null;
    detachWorker(pool, true);
    pumpPool(state, pool);
    return;
  }

  if (running.cancelTimer === null) {
    running.cancelTimer = setTimeout(() => {
      if (pool.running !== running) return;
      running.cancelTimer = null;
      pool.running = null;
      detachWorker(pool, true);
      pumpPool(state, pool);
    }, pool.cancelTerminateMs);
  }
}

function cancelQueuedMatching(
  pool: KindPool,
  predicate: (job: QueuedJob) => boolean,
  status: 'cancelled' | 'superseded',
): void {
  for (let i = pool.queue.length - 1; i >= 0; i -= 1) {
    const queued = pool.queue[i];
    if (queued && predicate(queued)) {
      pool.queue.splice(i, 1);
      settleCancel(queued, status);
    }
  }
}

function supersedePreviewJobs(state: ManagerState, pool: KindPool, key: string): void {
  cancelQueuedMatching(pool, (q) => q.lane === 'preview' && q.key === key, 'superseded');
  if (pool.running && pool.running.lane === 'preview' && pool.running.key === key) {
    cancelRunningJob(state, pool, 'superseded');
  }
}

function submitToPool<TIn, TOut>(state: ManagerState, spec: JobSpec<TIn>): JobHandle<TOut> {
  if (state.disposed) {
    throw new Error('JobManager is disposed');
  }
  if (spec.inputHash !== undefined && state.cache.has(spec.inputHash)) {
    state.nextJobId += 1;
    const hit = state.cache.get(spec.inputHash) as TOut;
    return {
      id: state.nextJobId,
      kind: spec.kind,
      key: spec.key,
      lane: spec.lane,
      promise: Promise.resolve(hit),
      cancel: (): void => {},
      getStatus: (): JobStatus => 'completed',
    };
  }

  const pool = state.pools.get(spec.kind);
  if (!pool) {
    throw new Error(`No worker registered for compute job kind "${spec.kind}"`);
  }
  if (spec.lane === 'preview') {
    supersedePreviewJobs(state, pool, spec.key);
  }

  state.nextJobId += 1;
  let resolveFn: (value: unknown) => void = () => {};
  let rejectFn: (error: unknown) => void = () => {};
  const promise = new Promise<TOut>((resolve, reject) => {
    resolveFn = resolve as (value: unknown) => void;
    rejectFn = reject;
  });

  const job: QueuedJob = {
    id: state.nextJobId,
    kind: spec.kind,
    key: spec.key,
    lane: spec.lane,
    input: spec.input,
    inputHash: spec.inputHash,
    onProgress: spec.onProgress,
    cancelSignal: createCancelSignal(),
    status: 'queued',
    resolve: resolveFn,
    reject: rejectFn,
  };
  pool.queue.push(job);
  pumpPool(state, pool);

  return {
    id: job.id,
    kind: job.kind,
    key: job.key,
    lane: job.lane,
    promise,
    cancel: (): void => {
      if (job.status === 'queued') {
        const idx = pool.queue.indexOf(job);
        if (idx >= 0) pool.queue.splice(idx, 1);
        settleCancel(job, 'cancelled');
      } else if (pool.running === job && job.status === 'running') {
        cancelRunningJob(state, pool, 'cancelled');
      }
    },
    getStatus: (): JobStatus => job.status,
  };
}

function disposeManagerState(state: ManagerState): void {
  if (state.disposed) return;
  state.disposed = true;
  for (const pool of state.pools.values()) {
    if (pool.running) {
      clearCancelTimer(pool.running);
      settleCancel(pool.running, 'cancelled');
      if (pool.worker) {
        try {
          pool.worker.postMessage({ kind: 'cancel', id: pool.running.id }, []);
        } catch {
          // Worker may already be closed.
        }
      }
      pool.running = null;
    }
    for (const queued of pool.queue.splice(0)) settleCancel(queued, 'cancelled');
    detachWorker(pool, true);
  }
  state.pools.clear();
  state.cache.clear();
}

/**
 * Shared multi-lane worker job manager with preview coalescing, Atomics + terminate
 * cancellation (<= 100 ms fallback), and an ephemeral LRU inputHash cache.
 */
export function createJobManager(options?: JobManagerOptions): JobManager {
  const state: ManagerState = {
    cache: createResultCache(options?.cacheMaxEntries ?? 32),
    pools: new Map<string, KindPool>(),
    defaultCancelTerminateMs: options?.cancelTerminateMs ?? DEFAULT_CANCEL_TERMINATE_MS,
    nextJobId: 0,
    disposed: false,
  };

  return {
    registerWorker: (kind, factory, regOptions): void => {
      if (state.disposed) {
        throw new Error('Cannot register worker on disposed JobManager');
      }
      const existing = state.pools.get(kind);
      if (existing) {
        if (existing.running) cancelRunningJob(state, existing, 'cancelled');
        for (const q of existing.queue.splice(0)) settleCancel(q, 'cancelled');
        detachWorker(existing, true);
      }
      state.pools.set(kind, {
        kind,
        factory,
        cancelTerminateMs: regOptions?.cancelTerminateMs ?? state.defaultCancelTerminateMs,
        worker: null,
        running: null,
        queue: [],
      });
    },

    hasWorker: (kind): boolean => state.pools.has(kind),

    submit: <TIn, TOut = unknown>(spec: JobSpec<TIn>): JobHandle<TOut> =>
      submitToPool<TIn, TOut>(state, spec),

    cancelKey: (kind, key): void => {
      const pool = state.pools.get(kind);
      if (!pool) return;
      cancelQueuedMatching(pool, (q) => q.key === key, 'cancelled');
      if (pool.running && pool.running.key === key) {
        cancelRunningJob(state, pool, 'cancelled');
      }
    },

    cancelAll: (): void => {
      for (const pool of state.pools.values()) {
        for (const queued of pool.queue.splice(0)) settleCancel(queued, 'cancelled');
        if (pool.running) cancelRunningJob(state, pool, 'cancelled');
      }
    },

    clearCache: (): void => {
      state.cache.clear();
    },

    getStats: (): JobManagerStats => {
      let activeJobs = 0;
      let queuedJobs = 0;
      for (const pool of state.pools.values()) {
        if (pool.running !== null) activeJobs += 1;
        queuedJobs += pool.queue.length;
      }
      return {
        registeredKinds: state.pools.size,
        activeJobs,
        queuedJobs,
        cacheSize: state.cache.size(),
      };
    },

    dispose: (): void => {
      disposeManagerState(state);
    },
  };
}
