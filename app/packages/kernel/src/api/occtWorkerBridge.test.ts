import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SpikeWorkerRequest, SpikeWorkerResponse } from '../protocol/spikeTypes';
import { createOcctWorkerBridge } from './occtWorkerBridge';

class FakeWorker {
  onmessage: ((event: MessageEvent<SpikeWorkerResponse>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent<unknown>) => void) | null = null;
  readonly posted: SpikeWorkerRequest[] = [];

  postMessage(message: SpikeWorkerRequest): void {
    this.posted.push(message);
  }

  replyInit(index: number): void {
    const request = this.posted[index];
    if (!request) throw new Error(`no request ${String(index)}`);
    this.onmessage?.({
      data: {
        kind: 'result',
        requestId: request.requestId,
        op: 'init',
        payload: { totalMs: 1, fetchMs: 1, compileMs: 0, initMs: 0, wasmBytes: 1 },
      },
    } as MessageEvent<SpikeWorkerResponse>);
  }

  terminate(): void {
    // no-op
  }
}

function setup(timeoutMs = 1000) {
  const worker = new FakeWorker();
  const bridge = createOcctWorkerBridge({
    timeoutMs,
    createWorker: () => worker as unknown as Worker,
  });
  return { worker, bridge };
}

describe('OcctWorkerBridge init', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('retries init after a timeout instead of failing until a reload', async () => {
    vi.useFakeTimers();
    const { worker, bridge } = setup(1000);
    const first = bridge.init();
    const firstFailed = expect(first).rejects.toThrow(/timed out after 1000 ms/);
    await vi.advanceTimersByTimeAsync(1000);
    await firstFailed;

    const second = bridge.init();
    expect(second).not.toBe(first);
    expect(worker.posted.filter((m) => m.op === 'init')).toHaveLength(2);
    worker.replyInit(1);
    await expect(second).resolves.toMatchObject({ wasmBytes: 1 });
    // Once ready, init is cached again.
    expect(bridge.init()).toBe(second);
  });

  it('retries init after a worker error', async () => {
    const { worker, bridge } = setup();
    const first = bridge.init();
    worker.onerror?.({ message: 'boom' } as ErrorEvent);
    await expect(first).rejects.toThrow(/OCCT worker error: boom/);
    const second = bridge.init();
    worker.replyInit(1);
    await expect(second).resolves.toMatchObject({ wasmBytes: 1 });
  });

  it('retries init after an error reply', async () => {
    const { worker, bridge } = setup();
    const first = bridge.init();
    const request = worker.posted[0];
    worker.onmessage?.({
      data: { kind: 'error', requestId: request?.requestId ?? '', message: 'fetch failed' },
    } as MessageEvent<SpikeWorkerResponse>);
    await expect(first).rejects.toThrow(/init failed: fetch failed/);
    const second = bridge.init();
    worker.replyInit(1);
    await expect(second).resolves.toMatchObject({ wasmBytes: 1 });
  });

  it('shares one pending init between callers', () => {
    const { worker, bridge } = setup();
    const a = bridge.init();
    const b = bridge.init();
    expect(a).toBe(b);
    expect(worker.posted).toHaveLength(1);
    worker.replyInit(0);
  });
});
