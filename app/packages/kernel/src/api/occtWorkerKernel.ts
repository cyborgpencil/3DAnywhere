import type {
  SpikeInitResult,
  SpikeMemoryResult,
  SpikeRebuild10Result,
  SpikeStepRoundTripResult,
  SpikeWorkerOp,
  SpikeWorkerRequest,
  SpikeWorkerResponse,
} from '../protocol/spikeTypes';

export type OcctWorkerKernelOptions = {
  readonly timeoutMs?: number;
  readonly createWorker?: () => Worker;
};

export type OcctWorkerKernel = {
  readonly init: (timeoutMs?: number) => Promise<SpikeInitResult>;
  readonly rebuild10: (timeoutMs?: number) => Promise<SpikeRebuild10Result>;
  readonly stepRoundTrip: (timeoutMs?: number) => Promise<SpikeStepRoundTripResult>;
  readonly memory: (timeoutMs?: number) => Promise<SpikeMemoryResult>;
  readonly terminate: () => void;
};

type SpikeWorkerResultPayload = Extract<SpikeWorkerResponse, { kind: 'result' }>['payload'];

const DEFAULT_TIMEOUT_MS = 120_000;

type PendingCall = {
  readonly op: SpikeWorkerOp;
  readonly timer: ReturnType<typeof setTimeout>;
  readonly resolve: (value: SpikeWorkerResponse) => void;
  readonly reject: (reason: Error) => void;
};

function defaultCreateWorker(): Worker {
  return new Worker(new URL('../occt-worker/worker.ts', import.meta.url), {
    type: 'module',
  });
}

function rejectAllPending(pending: Map<string, PendingCall>, reason: Error): void {
  for (const [requestId, call] of pending.entries()) {
    clearTimeout(call.timer);
    pending.delete(requestId);
    call.reject(reason);
  }
}

/**
 * Spike client wrapping the real single-threaded OCCT module Web Worker with
 * structured-clone-safe request/response correlation and timeouts.
 */
export function createOcctWorkerKernel(options: OcctWorkerKernelOptions = {}): OcctWorkerKernel {
  const defaultTimeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const worker = (options.createWorker ?? defaultCreateWorker)();
  const pending = new Map<string, PendingCall>();
  let nextId = 1;
  let terminated = false;

  worker.onmessage = (event: MessageEvent<SpikeWorkerResponse>): void => {
    const response = event.data;
    const entry = pending.get(response.requestId);
    if (!entry) {
      return;
    }
    clearTimeout(entry.timer);
    pending.delete(response.requestId);
    if (response.kind === 'error') {
      entry.reject(new Error(`OCCT worker ${response.op} failed: ${response.message}`));
      return;
    }
    entry.resolve(response);
  };

  worker.onerror = (event: ErrorEvent): void => {
    const detail = event.message || 'Unknown OCCT worker error';
    rejectAllPending(pending, new Error(`OCCT worker error: ${detail}`));
  };

  worker.onmessageerror = (): void => {
    rejectAllPending(pending, new Error('OCCT worker message deserialization error'));
  };

  const send = <T extends SpikeWorkerResultPayload>(
    op: SpikeWorkerOp,
    timeoutMs = defaultTimeoutMs,
  ): Promise<T> => {
    if (terminated) {
      return Promise.reject(new Error(`OCCT worker already terminated before ${op}`));
    }
    const requestId = `spike-${String(nextId++)}`;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(requestId);
        reject(new Error(`OCCT worker ${op} timed out after ${String(timeoutMs)} ms`));
      }, timeoutMs);

      pending.set(requestId, {
        op,
        timer,
        resolve: (response) => {
          if (response.kind === 'result' && response.op === op) {
            resolve(response.payload as T);
            return;
          }
          reject(new Error(`Unexpected OCCT worker response for ${op}`));
        },
        reject,
      });

      const message: SpikeWorkerRequest = {
        kind: 'request',
        requestId,
        op,
      };
      worker.postMessage(message);
    });
  };

  return {
    init: (timeoutMs) => send<SpikeInitResult>('init', timeoutMs),
    rebuild10: (timeoutMs) => send<SpikeRebuild10Result>('rebuild10', timeoutMs),
    stepRoundTrip: (timeoutMs) => send<SpikeStepRoundTripResult>('stepRoundTrip', timeoutMs),
    memory: (timeoutMs) => send<SpikeMemoryResult>('memory', timeoutMs),
    terminate: () => {
      if (terminated) {
        return;
      }
      terminated = true;
      rejectAllPending(pending, new Error('OCCT worker terminated'));
      worker.terminate();
    },
  };
}
