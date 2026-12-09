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
import { KernelError, type KernelCallOptions } from './types';
import { createKernelRequestQueue, type KernelRequestQueue } from '../protocol/requestQueue';

export const DEFAULT_TIMEOUT_MS = 120_000;

export const DEFAULT_LANE: Record<KernelOpKind, KernelRequestLane> = {
  extrude: 'commit',
  boolean: 'commit',
  rebuild: 'commit',
  tessellate: 'preview',
  tessellateBatch: 'preview',
  importStep: 'job',
  exportStep: 'job',
  exportMesh: 'job',
  measureElement: 'job',
};

type PendingEntry = {
  readonly timer: ReturnType<typeof setTimeout>;
  readonly resolve: (value: KernelWorkerResponseMessage | SpikeWorkerResponse) => void;
  readonly reject: (reason: Error) => void;
  readonly onProgress?: KernelCallOptions['onProgress'];
};

export type ResultOf<Op extends KernelOpKind> = Extract<
  KernelWorkerResponseMessage,
  { kind: 'result'; op: Op }
>;

function defaultCreateWorker(): Worker {
  return new Worker(new URL('../occt-worker/worker.ts', import.meta.url), {
    type: 'module',
  });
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

export type OcctWorkerBridge = {
  readonly queue: KernelRequestQueue;
  readonly init: (timeoutMs?: number) => Promise<SpikeInitResult>;
  readonly send: <Op extends KernelOpKind>(
    op: Op,
    payload: Extract<KernelWorkerRequestMessage, { kind: 'request'; op: Op }>['payload'],
    callOptions: KernelCallOptions | undefined,
  ) => Promise<ResultOf<Op>['payload']>;
  readonly cancelRequest: (requestId: KernelRequestId) => boolean;
  readonly dispose: () => void;
};

type BridgeState = {
  readonly worker: Worker;
  readonly pending: Map<string, PendingEntry>;
  readonly queue: KernelRequestQueue;
  readonly defaultTimeoutMs: number;
  nextId: number;
  terminated: boolean;
  initPromise: Promise<SpikeInitResult> | null;
};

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
    entry.resolve(response);
  };
  state.worker.onerror = (event: ErrorEvent): void => {
    rejectAll(
      state.pending,
      new Error(`OCCT worker error: ${event.message || 'Unknown OCCT worker error'}`),
    );
  };
  state.worker.onmessageerror = (): void => {
    rejectAll(state.pending, new Error('OCCT worker message deserialization error'));
  };
}

function waitFor(
  state: BridgeState,
  requestId: KernelRequestId,
  timeoutMs: number,
  onProgress?: KernelCallOptions['onProgress'],
): Promise<KernelWorkerResponseMessage | SpikeWorkerResponse> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      state.pending.delete(requestId);
      reject(new Error(`OCCT worker timed out after ${String(timeoutMs)} ms`));
    }, timeoutMs);
    state.pending.set(requestId, { timer, resolve, reject, onProgress });
  });
}

function initWorker(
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
    const response = await waitFor(state, requestId, timeoutMs);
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
  // Any failure (error reply, timeout, worker error) clears the cached promise so the next
  // Extrude or kernel call retries init instead of failing until a reload.
  const guarded: Promise<SpikeInitResult> = attempt.catch((error: unknown) => {
    if (state.initPromise === guarded) state.initPromise = null;
    throw error;
  });
  state.initPromise = guarded;
  return guarded;
}

function sendOp<Op extends KernelOpKind>(
  state: BridgeState,
  op: Op,
  payload: Extract<KernelWorkerRequestMessage, { kind: 'request'; op: Op }>['payload'],
  callOptions: KernelCallOptions | undefined,
): Promise<ResultOf<Op>['payload']> {
  const lane = callOptions?.lane ?? DEFAULT_LANE[op];
  const queued = state.queue.enqueue({
    lane,
    op,
    requestId: callOptions?.requestId,
    signal: callOptions?.signal,
    onProgress: callOptions?.onProgress,
    execute: async (ctx) => {
      await initWorker(state);
      ctx.throwIfCancelled();
      const requestId = ctx.requestId;
      const message = {
        kind: 'request' as const,
        requestId,
        lane,
        op,
        payload,
      } as Extract<KernelWorkerRequestMessage, { kind: 'request'; op: Op }>;
      state.worker.postMessage(message);
      const response = await waitFor(
        state,
        requestId,
        state.defaultTimeoutMs,
        callOptions?.onProgress,
      );
      ctx.throwIfCancelled();
      if (response.kind === 'error') {
        if ('error' in response) {
          throw toKernelError(response);
        }
        throw new KernelError('kernel-error', response.message);
      }
      if (response.kind !== 'result' || response.op !== op) {
        throw new KernelError('kernel-error', `Unexpected OCCT worker response for ${op}`);
      }
      return (response as ResultOf<Op>).payload;
    },
  });
  return queued.promise as Promise<ResultOf<Op>['payload']>;
}

/** PostMessage client for the OCCT worker, including init and request-queue send. */
export function createOcctWorkerBridge(options: {
  readonly timeoutMs?: number;
  readonly createWorker?: () => Worker;
}): OcctWorkerBridge {
  const state: BridgeState = {
    worker: (options.createWorker ?? defaultCreateWorker)(),
    pending: new Map(),
    queue: createKernelRequestQueue(),
    defaultTimeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    nextId: 0,
    terminated: false,
    initPromise: null,
  };
  attachWorker(state);
  return {
    queue: state.queue,
    init: (timeoutMs) => initWorker(state, timeoutMs),
    send: sendOp.bind(null, state) as OcctWorkerBridge['send'],
    cancelRequest: (requestId) => {
      const cancelled = state.queue.cancel(requestId);
      state.worker.postMessage({ kind: 'cancel', requestId } satisfies KernelWorkerRequestMessage);
      return cancelled;
    },
    dispose: () => {
      if (state.terminated) {
        return;
      }
      state.terminated = true;
      state.queue.cancelAll();
      rejectAll(state.pending, new Error('OCCT worker terminated'));
      state.worker.terminate();
    },
  };
}
