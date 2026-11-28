import { KernelError } from '../api/types';
import type {
  KernelOpKind,
  KernelProgressEvent,
  KernelRequestId,
  KernelRequestLane,
} from './types';

export type QueueExecutionContext = {
  readonly requestId: KernelRequestId;
  readonly lane: KernelRequestLane;
  readonly op: KernelOpKind;
  readonly isCancelled: () => boolean;
  readonly throwIfCancelled: () => void;
  readonly reportProgress: (fraction: number, message?: string) => void;
};

export type EnqueueKernelRequestParams<T> = {
  readonly lane: KernelRequestLane;
  readonly op: KernelOpKind;
  readonly requestId?: KernelRequestId | undefined;
  readonly signal?: AbortSignal | undefined;
  readonly onProgress?: ((event: KernelProgressEvent) => void) | undefined;
  readonly execute: (ctx: QueueExecutionContext) => Promise<T> | T;
};

export type EnqueuedKernelRequest<T> = {
  readonly requestId: KernelRequestId;
  readonly promise: Promise<T>;
};

export type KernelRequestQueue = {
  readonly enqueue: <T>(params: EnqueueKernelRequestParams<T>) => EnqueuedKernelRequest<T>;
  readonly cancel: (requestId: KernelRequestId) => boolean;
  readonly cancelLane: (lane: KernelRequestLane) => number;
  readonly cancelAll: () => number;
  readonly pendingCount: (lane?: KernelRequestLane) => number;
};

type QueuedEntry = {
  readonly requestId: KernelRequestId;
  readonly lane: KernelRequestLane;
  readonly op: KernelOpKind;
  readonly onProgress?: ((event: KernelProgressEvent) => void) | undefined;
  readonly execute: (ctx: QueueExecutionContext) => unknown;
  readonly resolve: (value: unknown) => void;
  readonly reject: (reason: unknown) => void;
  readonly detachAbort: () => void;
  cancelled: boolean;
  superseded: boolean;
  settled: boolean;
};

type QueueState = {
  nextId: number;
  running: QueuedEntry | null;
  readonly commitQueue: QueuedEntry[];
  readonly previewQueue: QueuedEntry[];
  readonly jobQueue: QueuedEntry[];
};

function laneQueue(state: QueueState, lane: KernelRequestLane): QueuedEntry[] {
  if (lane === 'commit') {
    return state.commitQueue;
  }
  if (lane === 'preview') {
    return state.previewQueue;
  }
  return state.jobQueue;
}

function rejectEntry(entry: QueuedEntry, code: 'cancelled' | 'superseded', message: string): void {
  if (entry.settled) {
    return;
  }
  entry.settled = true;
  if (code === 'superseded') {
    entry.superseded = true;
  } else {
    entry.cancelled = true;
  }
  entry.detachAbort();
  entry.reject(new KernelError(code, message));
}

function resolveEntry(entry: QueuedEntry, value: unknown): void {
  if (entry.settled) {
    return;
  }
  entry.settled = true;
  entry.detachAbort();
  entry.resolve(value);
}

function failEntry(entry: QueuedEntry, error: unknown): void {
  if (entry.settled) {
    return;
  }
  entry.settled = true;
  entry.detachAbort();
  entry.reject(error);
}

function takeNextEntry(state: QueueState): QueuedEntry | null {
  return state.commitQueue.shift() ?? state.previewQueue.shift() ?? state.jobQueue.shift() ?? null;
}

function buildExecutionContext(entry: QueuedEntry): QueueExecutionContext {
  const isCancelled = (): boolean => entry.cancelled || entry.superseded;
  return {
    requestId: entry.requestId,
    lane: entry.lane,
    op: entry.op,
    isCancelled,
    throwIfCancelled: () => {
      if (entry.superseded) {
        throw new KernelError('superseded', `Request "${entry.requestId}" was superseded.`);
      }
      if (entry.cancelled) {
        throw new KernelError('cancelled', `Request "${entry.requestId}" was cancelled.`);
      }
    },
    reportProgress: (fraction, message) => {
      if (isCancelled() || entry.settled || !entry.onProgress) {
        return;
      }
      const clamped = Math.max(0, Math.min(1, fraction));
      entry.onProgress(
        message !== undefined
          ? {
              requestId: entry.requestId,
              lane: entry.lane,
              op: entry.op,
              fraction: clamped,
              message,
            }
          : { requestId: entry.requestId, lane: entry.lane, op: entry.op, fraction: clamped },
      );
    },
  };
}

function pumpQueue(state: QueueState): void {
  if (state.running !== null) {
    return;
  }
  const next = takeNextEntry(state);
  if (!next) {
    return;
  }
  if (next.cancelled || next.superseded || next.settled) {
    pumpQueue(state);
    return;
  }
  state.running = next;
  const ctx = buildExecutionContext(next);
  Promise.resolve()
    .then(() => next.execute(ctx))
    .then(
      (result) => {
        resolveEntry(next, result);
      },
      (error: unknown) => {
        failEntry(next, error);
      },
    )
    .finally(() => {
      if (state.running === next) {
        state.running = null;
      }
      pumpQueue(state);
    });
}

function supersedePreviousPreviews(state: QueueState): void {
  while (state.previewQueue.length > 0) {
    const queued = state.previewQueue.shift();
    if (queued) {
      rejectEntry(queued, 'superseded', `Preview request "${queued.requestId}" was superseded.`);
    }
  }
  if (state.running?.lane === 'preview' && !state.running.settled) {
    rejectEntry(
      state.running,
      'superseded',
      `Preview request "${state.running.requestId}" was superseded.`,
    );
  }
}

function cancelQueuedByPredicate(
  queue: QueuedEntry[],
  predicate: (entry: QueuedEntry) => boolean,
): number {
  let count = 0;
  for (let i = queue.length - 1; i >= 0; i -= 1) {
    const entry = queue[i];
    if (entry && predicate(entry)) {
      queue.splice(i, 1);
      rejectEntry(entry, 'cancelled', `Request "${entry.requestId}" was cancelled.`);
      count += 1;
    }
  }
  return count;
}

function enqueueRequest<T>(
  state: QueueState,
  cancelById: (requestId: KernelRequestId) => boolean,
  params: EnqueueKernelRequestParams<T>,
): EnqueuedKernelRequest<T> {
  state.nextId += 1;
  const requestId = params.requestId ?? `kreq-${String(state.nextId)}`;
  if (params.signal?.aborted) {
    return {
      requestId,
      promise: Promise.reject(
        new KernelError('cancelled', `Request "${requestId}" was aborted before queueing.`),
      ),
    };
  }
  if (params.lane === 'preview') {
    supersedePreviousPreviews(state);
  }

  let resolveFn: (value: unknown) => void = () => {};
  let rejectFn: (reason: unknown) => void = () => {};
  const promise = new Promise<T>((resolve, reject) => {
    resolveFn = (v) => {
      resolve(v as T);
    };
    rejectFn = reject;
  });

  const onAbort = (): void => {
    cancelById(requestId);
  };
  params.signal?.addEventListener('abort', onAbort, { once: true });

  const entry: QueuedEntry = {
    requestId,
    lane: params.lane,
    op: params.op,
    onProgress: params.onProgress,
    execute: params.execute,
    resolve: resolveFn,
    reject: rejectFn,
    detachAbort: () => {
      params.signal?.removeEventListener('abort', onAbort);
    },
    cancelled: false,
    superseded: false,
    settled: false,
  };
  laneQueue(state, params.lane).push(entry);
  pumpQueue(state);
  return { requestId, promise };
}

/** Creates a 3-lane request queue (`commit` FIFO priority, `preview` latest-wins, `job` FIFO). */
export function createKernelRequestQueue(): KernelRequestQueue {
  const state: QueueState = {
    nextId: 0,
    running: null,
    commitQueue: [],
    previewQueue: [],
    jobQueue: [],
  };

  const cancelById = (requestId: KernelRequestId): boolean => {
    if (state.running?.requestId === requestId && !state.running.settled) {
      rejectEntry(state.running, 'cancelled', `Request "${requestId}" was cancelled.`);
      return true;
    }
    const removed =
      cancelQueuedByPredicate(state.commitQueue, (e) => e.requestId === requestId) +
      cancelQueuedByPredicate(state.previewQueue, (e) => e.requestId === requestId) +
      cancelQueuedByPredicate(state.jobQueue, (e) => e.requestId === requestId);
    return removed > 0;
  };

  return {
    enqueue: (params) => enqueueRequest(state, cancelById, params),
    cancel: cancelById,
    cancelLane: (lane: KernelRequestLane): number => {
      let count = cancelQueuedByPredicate(laneQueue(state, lane), () => true);
      if (state.running?.lane === lane && !state.running.settled) {
        rejectEntry(
          state.running,
          'cancelled',
          `Request "${state.running.requestId}" was cancelled.`,
        );
        count += 1;
      }
      return count;
    },
    cancelAll: (): number => {
      let count =
        cancelQueuedByPredicate(state.commitQueue, () => true) +
        cancelQueuedByPredicate(state.previewQueue, () => true) +
        cancelQueuedByPredicate(state.jobQueue, () => true);
      if (state.running && !state.running.settled) {
        rejectEntry(
          state.running,
          'cancelled',
          `Request "${state.running.requestId}" was cancelled.`,
        );
        count += 1;
      }
      return count;
    },
    pendingCount: (lane?: KernelRequestLane): number => {
      if (lane) {
        const runningMatch = state.running?.lane === lane && !state.running.settled ? 1 : 0;
        return laneQueue(state, lane).length + runningMatch;
      }
      const runningCount = state.running && !state.running.settled ? 1 : 0;
      return (
        state.commitQueue.length + state.previewQueue.length + state.jobQueue.length + runningCount
      );
    },
  };
}
