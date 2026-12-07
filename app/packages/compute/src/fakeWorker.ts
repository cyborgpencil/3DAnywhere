import {
  bindComputeWorkerHost,
  type ComputeWorkerHandler,
  type ComputeWorkerLike,
  type ComputeWorkerRequest,
  type ComputeWorkerResponse,
} from './protocol';

export type FakeComputeWorkerOptions = {
  /** If true, ignores posted requests so caller timeouts / terminate() fallback can be tested. */
  readonly stallOnRun?: boolean | undefined;
  /** Invoked when terminate() is called. */
  readonly onTerminate?: (() => void) | undefined;
};

export type FakeComputeWorker = ComputeWorkerLike & {
  readonly postedRequests: readonly ComputeWorkerRequest[];
  readonly postedTransfers: readonly (readonly Transferable[])[];
  readonly isTerminated: () => boolean;
  readonly emitError: () => void;
};

/**
 * In-process deterministic ComputeWorkerLike for unit tests without browser Worker globals.
 */
export function createFakeComputeWorker(
  handlers: Readonly<Record<string, ComputeWorkerHandler<never>>>,
  options?: FakeComputeWorkerOptions,
): FakeComputeWorker {
  const postedRequests: ComputeWorkerRequest[] = [];
  const postedTransfers: Transferable[][] = [];
  let terminated = false;

  const worker: FakeComputeWorker = {
    postedRequests,
    postedTransfers,
    onmessage: null,
    onerror: null,
    onmessageerror: null,
    isTerminated: (): boolean => terminated,
    emitError: (): void => {
      if (terminated) return;
      worker.onerror?.({ type: 'error' } as Event);
    },
    postMessage: (message: ComputeWorkerRequest, transfer: Transferable[]): void => {
      postedRequests.push(message);
      postedTransfers.push(transfer);
      if (terminated) return;
      if (options?.stallOnRun && message.kind === 'run') return;
      queueMicrotask(() => {
        if (!terminated) {
          void host.handleRequest(message);
        }
      });
    },
    terminate: (): void => {
      terminated = true;
      options?.onTerminate?.();
    },
  };

  const host = bindComputeWorkerHost(
    {
      onmessage: null,
      postMessage: (response: ComputeWorkerResponse): void => {
        if (terminated) return;
        worker.onmessage?.({ data: response } as MessageEvent<ComputeWorkerResponse>);
      },
    },
    handlers,
  );

  return worker;
}
