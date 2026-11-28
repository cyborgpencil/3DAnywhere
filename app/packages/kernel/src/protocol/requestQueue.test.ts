import { describe, expect, it } from 'vitest';
import { KernelError, isKernelError } from '../api/types';
import { createKernelRequestQueue } from './requestQueue';
import type { KernelWorkerRequestMessage, KernelWorkerResponseMessage } from './types';

function deferred(): { readonly promise: Promise<void>; readonly resolve: () => void } {
  let resolveFn: () => void = () => {};
  const promise = new Promise<void>((resolve) => {
    resolveFn = resolve;
  });
  return { promise, resolve: resolveFn };
}

describe('createKernelRequestQueue', () => {
  it('runs commit requests in strict FIFO order and ahead of preview/job lanes', async () => {
    const queue = createKernelRequestQueue();
    const order: string[] = [];
    const gate = deferred();

    const first = queue.enqueue({
      lane: 'commit',
      op: 'extrude',
      execute: async () => {
        order.push('commit-1-start');
        await gate.promise;
        order.push('commit-1-end');
        return 'c1';
      },
    });
    const job = queue.enqueue({
      lane: 'job',
      op: 'exportStep',
      execute: () => {
        order.push('job-1');
        return 'j1';
      },
    });
    const preview = queue.enqueue({
      lane: 'preview',
      op: 'tessellate',
      execute: () => {
        order.push('preview-1');
        return 'p1';
      },
    });
    const secondCommit = queue.enqueue({
      lane: 'commit',
      op: 'boolean',
      execute: () => {
        order.push('commit-2');
        return 'c2';
      },
    });

    gate.resolve();
    expect(
      await Promise.all([first.promise, secondCommit.promise, preview.promise, job.promise]),
    ).toEqual(['c1', 'c2', 'p1', 'j1']);
    expect(order).toEqual(['commit-1-start', 'commit-1-end', 'commit-2', 'preview-1', 'job-1']);
  });

  it('uses latest-wins superseding for preview requests (both running and queued)', async () => {
    const queue = createKernelRequestQueue();
    const gate = deferred();
    let firstCompletedAfterGate = false;

    const p1 = queue.enqueue({
      lane: 'preview',
      op: 'tessellate',
      requestId: 'p-1',
      execute: async (ctx) => {
        await gate.promise;
        if (!ctx.isCancelled()) {
          firstCompletedAfterGate = true;
        }
        return 'first';
      },
    });
    const p2 = queue.enqueue({
      lane: 'preview',
      op: 'tessellate',
      requestId: 'p-2',
      execute: () => 'second',
    });
    const p3 = queue.enqueue({
      lane: 'preview',
      op: 'tessellate',
      requestId: 'p-3',
      execute: () => 'third',
    });

    gate.resolve();

    const results = await Promise.allSettled([p1.promise, p2.promise, p3.promise]);
    expect(results[0].status).toBe('rejected');
    expect(results[1].status).toBe('rejected');
    if (results[0].status === 'rejected') {
      expect(isKernelError(results[0].reason) && results[0].reason.code).toBe('superseded');
    }
    if (results[1].status === 'rejected') {
      expect(isKernelError(results[1].reason) && results[1].reason.code).toBe('superseded');
    }
    expect(results[2]).toEqual({ status: 'fulfilled', value: 'third' });
    expect(firstCompletedAfterGate).toBe(false);
  });

  it('supports explicit cancel, cancelLane, and AbortSignal cancellation', async () => {
    const queue = createKernelRequestQueue();
    const gate = deferred();

    const blocker = queue.enqueue({
      lane: 'commit',
      op: 'rebuild',
      requestId: 'req-block',
      execute: async () => {
        await gate.promise;
        return 'ok';
      },
    });

    const jobA = queue.enqueue({
      lane: 'job',
      op: 'exportStep',
      requestId: 'req-job-a',
      execute: () => 'a',
    });
    const controller = new AbortController();
    const jobB = queue.enqueue({
      lane: 'job',
      op: 'exportMesh',
      requestId: 'req-job-b',
      signal: controller.signal,
      execute: () => 'b',
    });

    expect(queue.cancel('req-job-a')).toBe(true);
    expect(queue.cancel('missing-id')).toBe(false);
    controller.abort();

    const preAbortedController = new AbortController();
    preAbortedController.abort();
    const preAborted = queue.enqueue({
      lane: 'job',
      op: 'importStep',
      signal: preAbortedController.signal,
      execute: () => 'never',
    });

    gate.resolve();
    await expect(blocker.promise).resolves.toBe('ok');
    await expect(jobA.promise).rejects.toMatchObject({ code: 'cancelled' });
    await expect(jobB.promise).rejects.toMatchObject({ code: 'cancelled' });
    await expect(preAborted.promise).rejects.toMatchObject({ code: 'cancelled' });

    const gate2 = deferred();
    const j1 = queue.enqueue({
      lane: 'job',
      op: 'exportStep',
      execute: async () => {
        await gate2.promise;
        return '1';
      },
    });
    const j2 = queue.enqueue({
      lane: 'job',
      op: 'exportStep',
      execute: () => '2',
    });
    expect(queue.cancelLane('job')).toBe(2);
    gate2.resolve();
    await expect(j1.promise).rejects.toBeInstanceOf(KernelError);
    await expect(j2.promise).rejects.toBeInstanceOf(KernelError);
    expect(queue.pendingCount()).toBe(0);
  });

  it('keeps protocol worker messages structured-clone-safe', () => {
    const req: KernelWorkerRequestMessage = {
      kind: 'request',
      requestId: 'r-1',
      lane: 'commit',
      op: 'extrude',
      payload: {
        featureId: 'feat-1',
        distanceMm: 12,
        direction: 'positive',
        profile: {
          id: 'prof-1',
          closed: true,
          boundsMm: { minX: 0, minY: 0, maxX: 10, maxY: 20 },
          areaMm2: 200,
        },
      },
    };
    const res: KernelWorkerResponseMessage = {
      kind: 'result',
      requestId: 'r-1',
      op: 'tessellate',
      payload: {
        mesh: {
          handleId: 'h-1',
          positionsMm: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
          normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
          indices: new Uint32Array([0, 1, 2]),
          triangleCount: 1,
          boundingBoxMm: { min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 0 } },
        },
      },
    };

    expect(structuredClone(req)).toEqual(req);
    expect(structuredClone(res)).toEqual(res);
  });
});
