import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SpikeWorkerRequest, SpikeWorkerResponse } from '../protocol/spikeTypes';
import type { KernelWorkerRequestMessage, KernelWorkerResponseMessage } from '../protocol/types';
import type { KernelRestartEvent } from './types';
import { createOcctWorkerBridge } from './occtWorkerBridge';

class FakeWorker {
  onmessage:
    ((event: MessageEvent<SpikeWorkerResponse | KernelWorkerResponseMessage>) => void) | null =
    null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent<unknown>) => void) | null = null;
  readonly posted: (SpikeWorkerRequest | KernelWorkerRequestMessage)[] = [];
  terminated = false;

  postMessage(message: SpikeWorkerRequest | KernelWorkerRequestMessage): void {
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

  replyRebuild(index: number, wasmHeapBytes?: number): void {
    const request = this.posted[index];
    if (!request || request.kind !== 'request') throw new Error(`no request ${String(index)}`);
    this.onmessage?.({
      data: {
        kind: 'result',
        requestId: request.requestId,
        op: 'rebuild',
        payload: {
          status: 'ok',
          shapes: [],
          featureReports: [],
          rolledBackToLastGood: false,
        },
        ...(wasmHeapBytes !== undefined ? { wasmHeapBytes } : {}),
      },
    } as unknown as MessageEvent<KernelWorkerResponseMessage>);
  }

  terminate(): void {
    this.terminated = true;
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

function createScriptedWorkers(script: readonly ((w: FakeWorker) => void)[]) {
  const workers: FakeWorker[] = [];
  const createWorker = () => {
    const worker = new FakeWorker();
    const index = workers.length;
    workers.push(worker);
    const behavior = script[index];
    const origPost = worker.postMessage.bind(worker);
    worker.postMessage = (msg) => {
      origPost(msg);
      if (msg.kind === 'request' && msg.op === 'init') {
        queueMicrotask(() => {
          worker.replyInit(worker.posted.length - 1);
        });
        return;
      }
      behavior?.(worker);
    };
    return worker as unknown as Worker;
  };
  return { workers, createWorker };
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
    expect(worker.posted.filter((m) => m.kind === 'request' && m.op === 'init')).toHaveLength(2);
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

describe('OcctWorkerBridge supervisor', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('respawns worker after a crash, retries the job once, and keeps working', async () => {
    const events: KernelRestartEvent[] = [];
    const { workers, createWorker } = createScriptedWorkers([
      (w) => {
        queueMicrotask(() => {
          w.onerror?.({ message: 'wasm trap' } as ErrorEvent);
        });
      },
      (w) => {
        queueMicrotask(() => {
          w.replyRebuild(w.posted.length - 1, 64 * 1024 * 1024);
        });
      },
    ]);
    const bridge = createOcctWorkerBridge({
      createWorker,
      supervisorEnabled: true,
      onRestart: (ev) => events.push(ev),
    });

    const res = await bridge.send(
      'rebuild',
      { features: [], profiles: {}, planes: {}, axes: {}, points: {} },
      undefined,
    );
    expect(res.status).toBe('ok');
    expect(workers).toHaveLength(2);
    expect(workers[0]?.terminated).toBe(true);
    expect(workers[1]?.terminated).toBe(false);
    expect(events).toHaveLength(1);
    expect(events[0]?.reason).toBe('crash');
    expect(bridge.getSupervisorSnapshot()).toMatchObject({
      enabled: true,
      generation: 2,
      restartCount: 1,
      recycleCount: 0,
      wasmHeapBytes: 64 * 1024 * 1024,
    });
    bridge.dispose();
  });

  it('respawns hung worker on timeout and completes the retried job', async () => {
    vi.useFakeTimers();
    const events: KernelRestartEvent[] = [];
    const { workers, createWorker } = createScriptedWorkers([
      () => undefined,
      (w) => {
        queueMicrotask(() => {
          w.replyRebuild(w.posted.length - 1, 32 * 1024 * 1024);
        });
      },
    ]);
    const bridge = createOcctWorkerBridge({
      timeoutMs: 500,
      createWorker,
      supervisorEnabled: true,
      onRestart: (ev) => events.push(ev),
    });

    const pending = bridge.send(
      'rebuild',
      { features: [], profiles: {}, planes: {}, axes: {}, points: {} },
      undefined,
    );
    await vi.advanceTimersByTimeAsync(520);
    const result = await pending;
    expect(result.status).toBe('ok');
    expect(workers).toHaveLength(2);
    expect(workers[0]?.terminated).toBe(true);
    expect(events[0]?.reason).toBe('timeout');
    bridge.dispose();
  });

  it('stops auto-restarting when crash circuit breaker trips (3 crashes in 30s)', async () => {
    const alwaysCrash = (w: FakeWorker) => {
      queueMicrotask(() => {
        w.onerror?.({ message: 'repeated trap' } as ErrorEvent);
      });
    };
    const { createWorker } = createScriptedWorkers([
      alwaysCrash,
      alwaysCrash,
      alwaysCrash,
      alwaysCrash,
    ]);
    const bridge = createOcctWorkerBridge({
      createWorker,
      supervisorEnabled: true,
    });

    for (let i = 0; i < 3; i += 1) {
      await expect(
        bridge.send(
          'rebuild',
          { features: [], profiles: {}, planes: {}, axes: {}, points: {} },
          undefined,
        ),
      ).rejects.toThrow(/repeated trap/);
    }
    expect(bridge.getSupervisorSnapshot().restartCount).toBe(3);
    bridge.dispose();
  });

  it('recycles between jobs when WASM heap crosses threshold and bounds long session heap', async () => {
    const events: KernelRestartEvent[] = [];
    const { workers, createWorker } = createScriptedWorkers(
      Array.from({ length: 10 }, () => {
        let heap = 50_000;
        return (w: FakeWorker) => {
          heap += 60_000;
          queueMicrotask(() => {
            w.replyRebuild(w.posted.length - 1, heap);
          });
        };
      }),
    );
    const bridge = createOcctWorkerBridge({
      createWorker,
      supervisorEnabled: true,
      heapRecycleThresholdBytes: 150_000,
      onRestart: (ev) => events.push(ev),
    });

    for (let job = 0; job < 12; job += 1) {
      await bridge.send(
        'rebuild',
        { features: [], profiles: {}, planes: {}, axes: {}, points: {} },
        undefined,
      );
    }
    const snap = bridge.getSupervisorSnapshot();
    expect(snap.recycleCount).toBeGreaterThanOrEqual(4);
    expect(workers.length).toBe(1 + snap.recycleCount);
    expect(snap.peakWasmHeapBytes).toBeLessThanOrEqual(200_000);
    expect(events.every((e) => e.reason === 'heap-recycle')).toBe(true);

    // Replay jobs passing skipHeapRecycle: true must not trigger recursive recycles.
    const countBeforeReplay = snap.recycleCount;
    await bridge.send(
      'rebuild',
      { features: [], profiles: {}, planes: {}, axes: {}, points: {} },
      { skipHeapRecycle: true },
    );
    expect(bridge.getSupervisorSnapshot().recycleCount).toBe(countBeforeReplay);
    bridge.dispose();
  });
});
