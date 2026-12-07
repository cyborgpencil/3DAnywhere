export type JobLane = 'preview' | 'commit' | 'job';

export type JobStatus = 'queued' | 'running' | 'completed' | 'cancelled' | 'failed' | 'superseded';

export type JobProgress = {
  readonly done: number;
  readonly total: number;
  readonly message?: string | undefined;
};

export type JobSpec<TIn = unknown> = {
  readonly kind: string;
  readonly key: string;
  readonly lane: JobLane;
  readonly input: TIn;
  readonly inputHash?: string | undefined;
  readonly onProgress?: ((progress: JobProgress) => void) | undefined;
};

export type JobHandle<TOut = unknown> = {
  readonly id: number;
  readonly kind: string;
  readonly key: string;
  readonly lane: JobLane;
  readonly promise: Promise<TOut>;
  readonly cancel: () => void;
  readonly getStatus: () => JobStatus;
};

export type ComputeWorkerRequest<TIn = unknown> =
  | {
      readonly kind: 'run';
      readonly id: number;
      readonly jobKind: string;
      readonly input: TIn;
      readonly cancelBuffer?: SharedArrayBuffer | undefined;
    }
  | {
      readonly kind: 'cancel';
      readonly id: number;
    };

export type ComputeWorkerResponse<TOut = unknown> =
  | {
      readonly kind: 'progress';
      readonly id: number;
      readonly done: number;
      readonly total: number;
      readonly message?: string | undefined;
    }
  | {
      readonly kind: 'result';
      readonly id: number;
      readonly output: TOut;
    }
  | {
      readonly kind: 'error';
      readonly id: number;
      readonly message: string;
    }
  | {
      readonly kind: 'cancelled';
      readonly id: number;
    };

export type ComputeWorkerLike = {
  postMessage: (message: ComputeWorkerRequest, transfer: Transferable[]) => void;
  terminate: () => void;
  onmessage: ((event: MessageEvent<ComputeWorkerResponse>) => void) | null;
  onerror: ((event: Event) => void) | null;
  onmessageerror?: ((event: MessageEvent) => void) | null;
};

export type CancelSignal = {
  readonly buffer: SharedArrayBuffer | undefined;
  readonly cancel: () => void;
  readonly isCancelled: () => boolean;
};

export class ComputeJobCancelledError extends Error {
  readonly status: 'cancelled' | 'superseded';

  constructor(status: 'cancelled' | 'superseded', message?: string) {
    super(
      message ?? (status === 'superseded' ? 'Compute job superseded' : 'Compute job cancelled'),
    );
    this.name = 'ComputeJobCancelledError';
    this.status = status;
  }
}

export function isComputeJobCancelledError(error: unknown): error is ComputeJobCancelledError {
  return error instanceof ComputeJobCancelledError;
}

/**
 * Allocates an Atomics-backed SharedArrayBuffer cancellation flag when running
 * in a cross-origin isolated environment; falls back to an in-memory boolean.
 */
export function createCancelSignal(): CancelSignal {
  const canUseSab =
    typeof SharedArrayBuffer !== 'undefined' &&
    typeof Atomics !== 'undefined' &&
    (globalThis as { readonly crossOriginIsolated?: boolean }).crossOriginIsolated === true;

  if (!canUseSab) {
    let flagged = false;
    return {
      buffer: undefined,
      cancel: (): void => {
        flagged = true;
      },
      isCancelled: (): boolean => flagged,
    };
  }

  const buffer = new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT);
  const view = new Int32Array(buffer);
  return {
    buffer,
    cancel: (): void => {
      Atomics.store(view, 0, 1);
    },
    isCancelled: (): boolean => Atomics.load(view, 0) !== 0,
  };
}

/** Reads an optional SharedArrayBuffer Atomics cancellation word inside a worker. */
export function isCancelBufferSignalled(buffer: SharedArrayBuffer | undefined): boolean {
  if (!buffer || typeof Atomics === 'undefined') return false;
  return Atomics.load(new Int32Array(buffer), 0) !== 0;
}

function walkTransferables(
  value: unknown,
  seenObjects: WeakSet<object>,
  found: Set<Transferable>,
): void {
  if (value === null || typeof value !== 'object') return;
  if (seenObjects.has(value)) return;
  seenObjects.add(value);

  if (typeof SharedArrayBuffer !== 'undefined' && value instanceof SharedArrayBuffer) {
    return;
  }
  if (value instanceof ArrayBuffer) {
    found.add(value);
    return;
  }
  if (ArrayBuffer.isView(value)) {
    const backing = value.buffer;
    if (
      backing instanceof ArrayBuffer &&
      (typeof SharedArrayBuffer === 'undefined' || !(backing instanceof SharedArrayBuffer))
    ) {
      found.add(backing);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      walkTransferables(item, seenObjects, found);
    }
    return;
  }
  for (const key of Object.keys(value)) {
    walkTransferables((value as Record<string, unknown>)[key], seenObjects, found);
  }
}

/** Collects unique transferable ArrayBuffers recursively, excluding SharedArrayBuffer. */
export function collectTransferables(value: unknown): Transferable[] {
  const found = new Set<Transferable>();
  walkTransferables(value, new WeakSet<object>(), found);
  return [...found];
}

export type ComputeWorkerJobContext = {
  readonly id: number;
  readonly jobKind: string;
  readonly isCancelled: () => boolean;
  readonly onProgress: (done: number, total: number, message?: string) => void;
};

export type ComputeWorkerHandler<TIn = unknown, TOut = unknown> = (
  input: TIn,
  context: ComputeWorkerJobContext,
) => Promise<TOut> | TOut;

export type ComputeWorkerHostScope = {
  onmessage: ((event: MessageEvent<ComputeWorkerRequest>) => void) | null;
  postMessage: (message: ComputeWorkerResponse, transfer: Transferable[]) => void;
};

/**
 * Binds a DedicatedWorkerGlobalScope (or test double) to typed compute handlers
 * with Atomics cancellation checks and automatic transferable buffer extraction.
 */
export function bindComputeWorkerHost(
  scope: ComputeWorkerHostScope,
  handlers: Readonly<Record<string, ComputeWorkerHandler<never>>>,
): { readonly handleRequest: (request: ComputeWorkerRequest) => Promise<void> } {
  const cancelledIds = new Set<number>();

  const post = (message: ComputeWorkerResponse): void => {
    const transfer = message.kind === 'result' ? collectTransferables(message.output) : [];
    scope.postMessage(message, transfer);
  };

  const handleRequest = async (request: ComputeWorkerRequest): Promise<void> => {
    if (request.kind === 'cancel') {
      cancelledIds.add(request.id);
      return;
    }
    const { id, jobKind, input, cancelBuffer } = request;
    cancelledIds.delete(id);
    const handler = handlers[jobKind] as ComputeWorkerHandler | undefined;
    if (!handler) {
      post({ kind: 'error', id, message: `Unknown compute job kind: ${jobKind}` });
      return;
    }

    const isCancelled = (): boolean =>
      cancelledIds.has(id) || isCancelBufferSignalled(cancelBuffer);

    try {
      const output = await handler(input, {
        id,
        jobKind,
        isCancelled,
        onProgress: (done, total, message): void => {
          if (!isCancelled()) {
            post({ kind: 'progress', id, done, total, message });
          }
        },
      });
      if (isCancelled()) {
        post({ kind: 'cancelled', id });
        return;
      }
      post({ kind: 'result', id, output });
    } catch (error: unknown) {
      if (isCancelled()) {
        post({ kind: 'cancelled', id });
        return;
      }
      post({
        kind: 'error',
        id,
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      cancelledIds.delete(id);
    }
  };

  scope.onmessage = (event: MessageEvent<ComputeWorkerRequest>): void => {
    void handleRequest(event.data);
  };

  return { handleRequest };
}
