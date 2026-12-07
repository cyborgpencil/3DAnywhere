import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  collectTransferables,
  ComputeJobCancelledError,
  createFakeComputeWorker,
  createJobManager,
  createResultCache,
  isComputeJobCancelledError,
  type ComputeWorkerJobContext,
  type JobProgress,
} from './index';

describe('@3da/compute', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('orders queued lanes commit > preview > job and preserves FIFO within a lane', async () => {
    const order: string[] = [];
    const releaseFirst: { current: (() => void) | null } = { current: null };
    const manager = createJobManager({ cancelTerminateMs: 25 });

    manager.registerWorker('test', () =>
      createFakeComputeWorker({
        test: async (input: { readonly name: string; readonly hold?: boolean }) => {
          order.push(input.name);
          if (input.hold) {
            await new Promise<void>((resolve) => {
              releaseFirst.current = resolve;
            });
          }
          return input.name;
        },
      }),
    );

    const h0 = manager.submit({
      kind: 'test',
      key: 'k0',
      lane: 'job',
      input: { name: 'first', hold: true },
    });
    const hJob = manager.submit({
      kind: 'test',
      key: 'k1',
      lane: 'job',
      input: { name: 'job-queued' },
    });
    const hPreview = manager.submit({
      kind: 'test',
      key: 'k2',
      lane: 'preview',
      input: { name: 'preview-queued' },
    });
    const hCommit = manager.submit({
      kind: 'test',
      key: 'k3',
      lane: 'commit',
      input: { name: 'commit-queued' },
    });

    await Promise.resolve();
    releaseFirst.current?.();
    const results = await Promise.all([
      h0.promise,
      hJob.promise,
      hPreview.promise,
      hCommit.promise,
    ]);

    expect(results).toEqual(['first', 'job-queued', 'preview-queued', 'commit-queued']);
    expect(order).toEqual(['first', 'commit-queued', 'preview-queued', 'job-queued']);
    manager.dispose();
  });

  it('supersedes stale preview jobs sharing the same key (latest wins)', async () => {
    const releaseFirst: { current: (() => void) | null } = { current: null };
    const manager = createJobManager({ cancelTerminateMs: 0 });
    manager.registerWorker('sim', () =>
      createFakeComputeWorker({
        sim: async (input: { readonly v: number }) => {
          if (input.v === 1) {
            await new Promise<void>((resolve) => {
              releaseFirst.current = resolve;
            });
          }
          return input.v * 10;
        },
      }),
    );

    const first = manager.submit<{ readonly v: number }, number>({
      kind: 'sim',
      key: 'panel-1',
      lane: 'preview',
      input: { v: 1 },
    });
    const second = manager.submit<{ readonly v: number }, number>({
      kind: 'sim',
      key: 'panel-1',
      lane: 'preview',
      input: { v: 2 },
    });
    const third = manager.submit<{ readonly v: number }, number>({
      kind: 'sim',
      key: 'panel-1',
      lane: 'preview',
      input: { v: 3 },
    });

    releaseFirst.current?.();
    await expect(first.promise).rejects.toBeInstanceOf(ComputeJobCancelledError);
    await expect(second.promise).rejects.toBeInstanceOf(ComputeJobCancelledError);
    expect(first.getStatus()).toBe('superseded');
    expect(second.getStatus()).toBe('superseded');
    await expect(third.promise).resolves.toBe(30);
    expect(third.getStatus()).toBe('completed');
    manager.dispose();
  });

  it('supports cooperative Atomics cancellation while keeping warm worker alive', async () => {
    vi.stubGlobal('crossOriginIsolated', true);
    let terminations = 0;
    let workerCreates = 0;
    let sawAtomicsCancel = false;

    const manager = createJobManager({ cancelTerminateMs: 80 });
    manager.registerWorker('coop', () => {
      workerCreates += 1;
      return createFakeComputeWorker(
        {
          coop: async (_input: { readonly steps: number }, ctx: ComputeWorkerJobContext) => {
            for (let i = 0; i < 10; i += 1) {
              ctx.onProgress(i, 10);
              await new Promise((resolve) => setTimeout(resolve, 4));
              if (ctx.isCancelled()) {
                sawAtomicsCancel = true;
                return 'stopped';
              }
            }
            return 'done';
          },
        },
        {
          onTerminate: () => {
            terminations += 1;
          },
        },
      );
    });

    const progressUpdates: JobProgress[] = [];
    const h1 = manager.submit({
      kind: 'coop',
      key: 'coop-1',
      lane: 'job',
      input: { steps: 10 },
      onProgress: (p) => {
        progressUpdates.push(p);
        if (p.done === 1) {
          h1.cancel();
        }
      },
    });

    await expect(h1.promise).rejects.toSatisfy(
      (err: unknown) => isComputeJobCancelledError(err) && err.status === 'cancelled',
    );
    await new Promise((resolve) => setTimeout(resolve, 15));
    expect(sawAtomicsCancel).toBe(true);
    expect(terminations).toBe(0);
    expect(progressUpdates.length).toBeGreaterThanOrEqual(2);

    const h2 = manager.submit({
      kind: 'coop',
      key: 'coop-2',
      lane: 'job',
      input: { steps: 1 },
    });
    await expect(h2.promise).resolves.toBe('done');
    expect(workerCreates).toBe(1);
    manager.dispose();
  });

  it('terminates hung workers within <= 100 ms on cancel and respawns for next job', async () => {
    let stallFirst = true;
    let terminations = 0;
    const manager = createJobManager({ cancelTerminateMs: 25 });
    manager.registerWorker('hung', () =>
      createFakeComputeWorker(
        {
          hung: (input: { readonly label: string }) => input.label,
        },
        {
          stallOnRun: stallFirst,
          onTerminate: () => {
            terminations += 1;
          },
        },
      ),
    );

    const startedAt = performance.now();
    const h1 = manager.submit({ kind: 'hung', key: 'k', lane: 'job', input: { label: 'stuck' } });
    await Promise.resolve();
    h1.cancel();

    await expect(h1.promise).rejects.toBeInstanceOf(ComputeJobCancelledError);
    await new Promise((resolve) => setTimeout(resolve, 40));
    const elapsedMs = performance.now() - startedAt;
    expect(elapsedMs).toBeLessThan(100);
    expect(terminations).toBe(1);

    stallFirst = false;
    const h2 = manager.submit({
      kind: 'hung',
      key: 'k2',
      lane: 'job',
      input: { label: 'recovered' },
    });
    await expect(h2.promise).resolves.toBe('recovered');
    manager.dispose();
  });

  it('recovers cleanly after worker error events without dropping later queued jobs', async () => {
    const workerRef: { current: ReturnType<typeof createFakeComputeWorker> | null } = {
      current: null,
    };
    const manager = createJobManager();
    manager.registerWorker('crash', () => {
      const worker = createFakeComputeWorker({
        crash: async (input: { readonly fail?: boolean }) => {
          if (input.fail) {
            await new Promise<void>((resolve) => setTimeout(resolve, 15));
          }
          return 'ok';
        },
      });
      workerRef.current = worker;
      return worker;
    });

    const h1 = manager.submit({ kind: 'crash', key: 'c1', lane: 'job', input: { fail: true } });
    const h2 = manager.submit({ kind: 'crash', key: 'c2', lane: 'job', input: { fail: false } });
    await Promise.resolve();
    workerRef.current?.emitError();

    await expect(h1.promise).rejects.toThrow(/crashed/i);
    expect(h1.getStatus()).toBe('failed');
    await expect(h2.promise).resolves.toBe('ok');
    manager.dispose();
  });

  it('extracts transferable ArrayBuffers while excluding SharedArrayBuffer and duplicates', () => {
    const a = new Float32Array([1, 2, 3]);
    const b = new Uint16Array(a.buffer);
    const sab = new SharedArrayBuffer(8);
    const transfers = collectTransferables({ positions: a, alias: b, shared: sab, raw: a.buffer });
    expect(transfers).toHaveLength(1);
    expect(transfers[0]).toBe(a.buffer);
  });

  it('caches derived results by inputHash using LRU eviction without mutating external state', async () => {
    const lru = createResultCache<number>(2);
    lru.set('a', 1);
    lru.set('b', 2);
    expect(lru.get('a')).toBe(1);
    lru.set('c', 3);
    expect(lru.has('b')).toBe(false);
    expect(lru.keys()).toEqual(['a', 'c']);

    let runs = 0;
    const manager = createJobManager({ cacheMaxEntries: 2 });
    manager.registerWorker('hash', () =>
      createFakeComputeWorker({
        hash: (input: { readonly n: number }) => {
          runs += 1;
          return input.n * 2;
        },
      }),
    );

    const h1 = manager.submit({
      kind: 'hash',
      key: 'h',
      lane: 'job',
      input: { n: 7 },
      inputHash: 'h7',
    });
    await expect(h1.promise).resolves.toBe(14);
    const h2 = manager.submit({
      kind: 'hash',
      key: 'h',
      lane: 'job',
      input: { n: 7 },
      inputHash: 'h7',
    });
    await expect(h2.promise).resolves.toBe(14);
    expect(runs).toBe(1);
    expect(manager.getStats().cacheSize).toBe(1);
    manager.dispose();
  });
});
