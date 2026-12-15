import type {
  KernelOpKind,
  KernelRequestId,
  KernelRequestLane,
  KernelWorkerRequestMessage,
  KernelWorkerResponseMessage,
} from '../protocol/types';
import type {
  SpikeInitResult,
  SpikeWorkerRequest,
  SpikeWorkerResponse,
} from '../protocol/spikeTypes';
import { createKernelWorker } from './createKernelWorker';
import {
  KernelError,
  type KernelCallOptions,
  type KernelRestartEvent,
  type KernelRestartReason,
  type KernelSupervisorSnapshot,
} from './types';
import {
  buildSupervisorSnapshot,
  canAutoRestartCrash,
  createKernelSupervisorState,
  recordCrashTimestamp,
  recordRestartEvent,
  recordWasmHeapSample,
  setSupervisorHeapThreshold,
  type KernelSupervisorState,
} from './kernelSupervisor';
import { createKernelRequestQueue, type KernelRequestQueue } from '../protocol/requestQueue';

export const DEFAULT_TIMEOUT_MS = 120_000;

export const DEFAULT_LANE: Record<KernelOpKind, KernelRequestLane> = {
  extrude: 'commit',
  boolean: 'commit',
  rebuild: 'commit',
  tessellate: 'preview',
  tessellateBatch: 'preview',
  importStep: 'job',
  importIges: 'job',
  exportStep: 'job',
  exportMesh: 'job',
  measureElement: 'job',
};

export type ResultOf<Op extends KernelOpKind> = Extract<
  KernelWorkerResponseMessage,
  { kind: 'result'; op: Op }
>;

export type DirectKernelSend = (
  op: KernelOpKind,
  payload: unknown,
  options?: {
    readonly lane?: KernelRequestLane | undefined;
    readonly skipHeapRecycle?: boolean | undefined;
  },
) => Promise<unknown>;

export type OcctWorkerBridgeOptions = {
  readonly timeoutMs?: number | undefined;
  readonly createWorker?: (() => Worker) | undefined;
  readonly supervisorEnabled?: boolean | undefined;
  readonly heapRecycleThresholdBytes?: number | undefined;
  readonly onRestart?: ((event: KernelRestartEvent) => void) | undefined;
  readonly onBeforeRetry?:
    ((op: KernelOpKind, directSend: DirectKernelSend) => Promise<void> | void) | undefined;
};

type PendingEntry = {
  readonly timer: ReturnType<typeof setTimeout>;
  readonly skipHeapRecycle: boolean;
  readonly resolve: (value: KernelWorkerResponseMessage | SpikeWorkerResponse) => void;
  readonly reject: (reason: Error) => void;
  readonly onProgress?: KernelCallOptions['onProgress'];
};

class WorkerRestartedError extends Error {
  readonly reason: KernelRestartReason;
  constructor(reason: KernelRestartReason, message: string) {
    super(message);
    this.name = 'WorkerRestartedError';
    this.reason = reason;
  }
}

export type OcctWorkerBridge = {
  readonly queue: KernelRequestQueue;
  readonly init: (timeoutMs?: number) => Promise<SpikeInitResult>;
  readonly send: <Op extends KernelOpKind>(
    op: Op,
    payload: Extract<KernelWorkerRequestMessage, { kind: 'request'; op: Op }>['payload'],
    callOptions: KernelCallOptions | undefined,
  ) => Promise<ResultOf<Op>['payload']>;
  readonly cancelRequest: (requestId: KernelRequestId) => boolean;
  readonly getSupervisorSnapshot: () => KernelSupervisorSnapshot;
  readonly setHeapRecycleThresholdBytes: (bytes: number) => void;
  readonly simulateCrash: (reason?: 'crash' | 'timeout') => void;
  readonly dispose: () => void;
};

type BridgeState = {
  worker: Worker;
  readonly createWorker: () => Worker;
  readonly pending: Map<string, PendingEntry>;
  readonly queue: KernelRequestQueue;
  readonly defaultTimeoutMs: number;
  readonly supervisor: KernelSupervisorState;
  readonly onRestart: ((event: KernelRestartEvent) => void) | undefined;
  readonly onBeforeRetry:
    ((op: KernelOpKind, directSend: DirectKernelSend) => Promise<void> | void) | undefined;
  nextId: number;
  terminated: boolean;
  initPromise: Promise<SpikeInitResult> | null;
};

function defaultCreateWorker(): Worker {
  return createKernelWorker();
}

function rejectAll(pending: Map<string, PendingEntry>, reason: Error): void {
  for (const [id, entry] of pending.entries()) {
    clearTimeout(entry.timer);
    pending.delete(id);
    entry.reject(reason);
  }
}

function toKernelError(message: KernelWorkerResponseMessage & { kind: 'error' }): KernelError {
  return new KernelError(message.error.code, message.error.message, message.error.featureId);
}

function detachWorkerHandlers(worker: Worker): void {
  worker.onmessage = null;
  worker.onerror = null;
  worker.onmessageerror = null;
}

function swapWorker(
  state: BridgeState,
  reason: KernelRestartReason,
  detail: string | undefined,
): KernelRestartEvent {
  const previous = state.worker;
  detachWorkerHandlers(previous);
  previous.terminate();
  state.initPromise = null;
  state.worker = state.createWorker();
  attachWorker(state);
  const event = recordRestartEvent(state.supervisor, reason, detail);
  state.onRestart?.(event);
  return event;
}

function handleCrashOrTimeout(
  state: BridgeState,
  reason: 'crash' | 'timeout',
  detail: string,
): void {
  if (state.terminated) {
    return;
  }
  if (!state.supervisor.enabled || !canAutoRestartCrash(state.supervisor)) {
    rejectAll(state.pending, new Error(detail));
    return;
  }
  recordCrashTimestamp(state.supervisor);
  swapWorker(state, reason, detail);
  rejectAll(state.pending, new WorkerRestartedError(reason, detail));
}

function attachWorker(state: BridgeState): void {
  state.worker.onmessage = (
    event: MessageEvent<KernelWorkerResponseMessage | SpikeWorkerResponse>,
  ): void => {
    const response = event.data;
    if (response.kind === 'progress') {
      state.pending.get(response.event.requestId)?.onProgress?.(response.event);
      return;
    }
    const entry = state.pending.get(response.requestId);
    if (entry === undefined) {
      return;
    }
    clearTimeout(entry.timer);
    state.pending.delete(response.requestId);
    const heapBytes = (response as { readonly wasmHeapBytes?: number | undefined }).wasmHeapBytes;
    if (heapBytes !== undefined) {
      recordWasmHeapSample(state.supervisor, heapBytes, entry.skipHeapRecycle);
    }
    entry.resolve(response);
  };
  state.worker.onerror = (event: ErrorEvent): void => {
    const detail = `OCCT worker error: ${event.message || 'Unknown OCCT worker error'}`;
    handleCrashOrTimeout(state, 'crash', detail);
  };
  state.worker.onmessageerror = (): void => {
    handleCrashOrTimeout(state, 'crash', 'OCCT worker message deserialization error');
  };
}

function waitFor(
  state: BridgeState,
  requestId: KernelRequestId,
  timeoutMs: number,
  skipHeapRecycle: boolean,
  onProgress?: KernelCallOptions['onProgress'],
): Promise<KernelWorkerResponseMessage | SpikeWorkerResponse> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const detail = `OCCT worker timed out after ${String(timeoutMs)} ms`;
      if (state.supervisor.enabled) {
        handleCrashOrTimeout(state, 'timeout', detail);
        return;
      }
      state.pending.delete(requestId);
      reject(new Error(detail));
    }, timeoutMs);
    state.pending.set(requestId, { timer, skipHeapRecycle, resolve, reject, onProgress });
  });
}

function initWorkerOnce(
  state: BridgeState,
  timeoutMs = state.defaultTimeoutMs,
): Promise<SpikeInitResult> {
  if (state.initPromise !== null) {
    return state.initPromise;
  }
  if (state.terminated) {
    return Promise.reject(new Error('OCCT worker already terminated before init'));
  }
  state.nextId += 1;
  const requestId = `occt-init-${String(state.nextId)}`;
  const attempt = (async () => {
    const message: SpikeWorkerRequest = { kind: 'request', requestId, op: 'init' };
    state.worker.postMessage(message);
    const response = await waitFor(state, requestId, timeoutMs, true);
    if (response.kind === 'error') {
      if ('message' in response) {
        throw new Error(`OCCT worker init failed: ${response.message}`);
      }
      throw toKernelError(response);
    }
    if (response.kind !== 'result' || response.op !== 'init') {
      throw new Error('Unexpected OCCT worker init response');
    }
    return response.payload;
  })();
  // Any failure clears the cached promise so the next call retries init instead of sticking failed.
  const guarded: Promise<SpikeInitResult> = attempt.catch((error: unknown) => {
    if (state.initPromise === guarded) state.initPromise = null;
    throw error;
  });
  state.initPromise = guarded;
  return guarded;
}

function initWorkerWithSupervisor(
  state: BridgeState,
  timeoutMs?: number,
): Promise<SpikeInitResult> {
  if (!state.supervisor.enabled) {
    return initWorkerOnce(state, timeoutMs);
  }
  return initWorkerOnce(state, timeoutMs).catch((error: unknown) => {
    if (error instanceof WorkerRestartedError && !state.terminated) {
      return initWorkerOnce(state, timeoutMs);
    }
    throw error;
  });
}

async function postOpDirect<Op extends KernelOpKind>(
  state: BridgeState,
  op: Op,
  payload: unknown,
  opts: {
    readonly requestId: string;
    readonly lane: KernelRequestLane;
    readonly skipHeapRecycle: boolean;
    readonly onProgress?: KernelCallOptions['onProgress'];
  },
): Promise<ResultOf<Op>['payload']> {
  await initWorkerOnce(state);
  const message = {
    kind: 'request' as const,
    requestId: opts.requestId,
    lane: opts.lane,
    op,
    payload,
  } as Extract<KernelWorkerRequestMessage, { kind: 'request'; op: Op }>;
  state.worker.postMessage(message);
  const response = await waitFor(
    state,
    opts.requestId,
    state.defaultTimeoutMs,
    opts.skipHeapRecycle,
    opts.onProgress,
  );
  if (response.kind === 'error') {
    if ('error' in response) {
      throw toKernelError(response);
    }
    throw new KernelError('kernel-error', response.message);
  }
  if (response.kind !== 'result' || response.op !== op) {
    throw new KernelError('kernel-error', `Unexpected OCCT worker response for ${op}`);
  }
  return (response as unknown as { readonly payload: ResultOf<Op>['payload'] }).payload;
}

function maybeRecycleBetweenJobs(state: BridgeState): void {
  if (!state.supervisor.enabled || state.terminated) {
    return;
  }
  if (state.supervisor.recyclePending && state.pending.size === 0) {
    swapWorker(state, 'heap-recycle', 'WASM heap threshold exceeded');
  }
}

function createDirectSend(state: BridgeState): DirectKernelSend {
  return (directOp, directPayload, directOpts) => {
    state.nextId += 1;
    return postOpDirect(state, directOp, directPayload, {
      requestId: `occt-replay-${String(state.nextId)}`,
      lane: directOpts?.lane ?? DEFAULT_LANE[directOp],
      skipHeapRecycle: directOpts?.skipHeapRecycle ?? true,
    });
  };
}

function sendOp<Op extends KernelOpKind>(
  state: BridgeState,
  op: Op,
  payload: Extract<KernelWorkerRequestMessage, { kind: 'request'; op: Op }>['payload'],
  callOptions: KernelCallOptions | undefined,
): Promise<ResultOf<Op>['payload']> {
  const lane = callOptions?.lane ?? DEFAULT_LANE[op];
  const skipHeapRecycle = callOptions?.skipHeapRecycle === true;
  const directSend = createDirectSend(state);
  const queued = state.queue.enqueue({
    lane,
    op,
    requestId: callOptions?.requestId,
    signal: callOptions?.signal,
    onProgress: callOptions?.onProgress,
    execute: async (ctx) => {
      const attemptOnce = async (attemptId: string): Promise<ResultOf<Op>['payload']> => {
        ctx.throwIfCancelled();
        const result = await postOpDirect(state, op, payload, {
          requestId: attemptId,
          lane,
          skipHeapRecycle,
          onProgress: callOptions?.onProgress,
        });
        ctx.throwIfCancelled();
        return result;
      };
      try {
        const result = await attemptOnce(ctx.requestId);
        maybeRecycleBetweenJobs(state);
        return result;
      } catch (error) {
        if (error instanceof WorkerRestartedError && !ctx.isCancelled() && !state.terminated) {
          await state.onBeforeRetry?.(op, directSend);
          ctx.throwIfCancelled();
          const retried = await attemptOnce(`${ctx.requestId}-retry`);
          maybeRecycleBetweenJobs(state);
          return retried;
        }
        throw error;
      }
    },
  });
  return queued.promise;
}

/** PostMessage client for the OCCT worker with optional crash/timeout supervision and heap recycle. */
export function createOcctWorkerBridge(options: OcctWorkerBridgeOptions = {}): OcctWorkerBridge {
  const createWorker = options.createWorker ?? defaultCreateWorker;
  const state: BridgeState = {
    worker: createWorker(),
    createWorker,
    pending: new Map(),
    queue: createKernelRequestQueue(),
    defaultTimeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    supervisor: createKernelSupervisorState(
      options.supervisorEnabled === true,
      options.heapRecycleThresholdBytes,
    ),
    onRestart: options.onRestart,
    onBeforeRetry: options.onBeforeRetry,
    nextId: 0,
    terminated: false,
    initPromise: null,
  };
  attachWorker(state);
  return {
    queue: state.queue,
    init: (timeoutMs) => initWorkerWithSupervisor(state, timeoutMs),
    send: sendOp.bind(null, state) as OcctWorkerBridge['send'],
    cancelRequest: (requestId) => {
      const cancelled = state.queue.cancel(requestId);
      state.worker.postMessage({ kind: 'cancel', requestId } satisfies KernelWorkerRequestMessage);
      return cancelled;
    },
    getSupervisorSnapshot: () => buildSupervisorSnapshot(state.supervisor),
    setHeapRecycleThresholdBytes: (bytes) => {
      setSupervisorHeapThreshold(state.supervisor, bytes);
    },
    simulateCrash: (reason = 'crash') => {
      const detail =
        reason === 'timeout' ? 'OCCT worker simulated timeout' : 'OCCT worker simulated crash';
      handleCrashOrTimeout(state, reason, detail);
    },
    dispose: () => {
      if (state.terminated) {
        return;
      }
      state.terminated = true;
      state.queue.cancelAll();
      rejectAll(state.pending, new Error('OCCT worker terminated'));
      detachWorkerHandlers(state.worker);
      state.worker.terminate();
    },
  };
}
