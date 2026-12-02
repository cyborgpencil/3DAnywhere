import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SpikeWorkerRequest, SpikeWorkerResponse } from '../protocol/spikeTypes';
import { createOcctWorkerKernel } from './occtWorkerKernel';

class FakeWorker {
  onmessage: ((event: MessageEvent<SpikeWorkerResponse>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent<unknown>) => void) | null = null;
  readonly posted: SpikeWorkerRequest[] = [];
  terminated = false;

  postMessage(message: SpikeWorkerRequest): void {
    this.posted.push(message);
  }

  emitResponse(response: SpikeWorkerResponse): void {
    this.onmessage?.({ data: response } as MessageEvent<SpikeWorkerResponse>);
  }

  emitError(message: string): void {
    this.onerror?.({ message } as ErrorEvent);
  }

  terminate(): void {
    this.terminated = true;
  }
}

describe('OcctWorkerKernel', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('correlates requests/responses and rejects on payload errors, timeouts, worker errors, and terminate', async () => {
    const fakeWorker = new FakeWorker();
    const kernel = createOcctWorkerKernel({
      createWorker: () => fakeWorker as unknown as Worker,
    });

    const initPromise = kernel.init();
    const req1 = fakeWorker.posted[0];
    expect(req1?.op).toBe('init');
    if (req1) {
      fakeWorker.emitResponse({
        kind: 'result',
        requestId: req1.requestId,
        op: 'init',
        payload: { totalMs: 400, fetchMs: 120, compileMs: 180, initMs: 100, wasmBytes: 12345 },
      });
    }
    await expect(initPromise).resolves.toMatchObject({ totalMs: 400, wasmBytes: 12345 });

    const rebuildPromise = kernel.rebuild10();
    const req2 = fakeWorker.posted[1];
    expect(req2?.op).toBe('rebuild10');
    if (req2) {
      fakeWorker.emitResponse({
        kind: 'result',
        requestId: req2.requestId,
        op: 'rebuild10',
        payload: { ms: 42, volumeMm3: 55000, featureCount: 10 },
      });
    }
    await expect(rebuildPromise).resolves.toEqual({ ms: 42, volumeMm3: 55000, featureCount: 10 });

    const errPromise = kernel.stepRoundTrip();
    const req3 = fakeWorker.posted[2];
    if (req3) {
      fakeWorker.emitResponse({
        kind: 'error',
        requestId: req3.requestId,
        op: 'stepRoundTrip',
        message: 'STEP failed',
      });
    }
    await expect(errPromise).rejects.toThrow('OCCT worker stepRoundTrip failed: STEP failed');

    try {
      vi.useFakeTimers();
      const timeoutWorker = new FakeWorker();
      const timeoutKernel = createOcctWorkerKernel({
        timeoutMs: 250,
        createWorker: () => timeoutWorker as unknown as Worker,
      });
      const promise = timeoutKernel.memory();
      const assertion = expect(promise).rejects.toThrow(
        'OCCT worker memory timed out after 250 ms',
      );
      await vi.advanceTimersByTimeAsync(250);
      await assertion;
    } finally {
      vi.useRealTimers();
    }

    const errWorker = new FakeWorker();
    const errKernel = createOcctWorkerKernel({
      createWorker: () => errWorker as unknown as Worker,
    });
    const p1 = errKernel.init();
    errWorker.emitError('Worker crashed');
    await expect(p1).rejects.toThrow('OCCT worker error: Worker crashed');

    const p2 = errKernel.rebuild10();
    errKernel.terminate();
    expect(errWorker.terminated).toBe(true);
    await expect(p2).rejects.toThrow('OCCT worker terminated');
    await expect(errKernel.memory()).rejects.toThrow(
      'OCCT worker already terminated before memory',
    );
  });
});
