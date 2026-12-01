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
  it('enforces FIFO commits, latest-wins previews, cancel/AbortSignal, and structured-clone messages', async () => {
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

    // Latest-wins superseding for preview requests (running and queued)
    const prevQueue = createKernelRequestQueue();
    const prevGate = deferred();
    let firstCompletedAfterGate = false;
    const p1 = prevQueue.enqueue({
      lane: 'preview',
      op: 'tessellate',
      requestId: 'p-1',
      execute: async (ctx) => {
        await prevGate.promise;
        if (!ctx.isCancelled()) {
          firstCompletedAfterGate = true;
        }
        return 'first';
      },
    });
    const p2 = prevQueue.enqueue({
      lane: 'preview',
      op: 'tessellate',
      requestId: 'p-2',
      execute: () => 'second',
    });
    const p3 = prevQueue.enqueue({
      lane: 'preview',
      op: 'tessellate',
      requestId: 'p-3',
      execute: () => 'third',
    });
    prevGate.resolve();
    const prevResults = await Promise.allSettled([p1.promise, p2.promise, p3.promise]);
    expect(prevResults[0].status).toBe('rejected');
    expect(prevResults[1].status).toBe('rejected');
    if (prevResults[0].status === 'rejected') {
      expect(isKernelError(prevResults[0].reason) && prevResults[0].reason.code).toBe('superseded');
    }
    if (prevResults[1].status === 'rejected') {
      expect(isKernelError(prevResults[1].reason) && prevResults[1].reason.code).toBe('superseded');
    }
    expect(prevResults[2]).toEqual({ status: 'fulfilled', value: 'third' });
    expect(firstCompletedAfterGate).toBe(false);

    // Explicit cancel, cancelLane, and AbortSignal cancellation
    const cancelQueue = createKernelRequestQueue();
    const cancelGate = deferred();
    const blocker = cancelQueue.enqueue({
      lane: 'commit',
      op: 'rebuild',
      requestId: 'req-block',
      execute: async () => {
        await cancelGate.promise;
        return 'ok';
      },
    });
    const jobA = cancelQueue.enqueue({
      lane: 'job',
      op: 'exportStep',
      requestId: 'req-job-a',
      execute: () => 'a',
    });
    const controller = new AbortController();
    const jobB = cancelQueue.enqueue({
      lane: 'job',
      op: 'exportMesh',
      requestId: 'req-job-b',
      signal: controller.signal,
      execute: () => 'b',
    });
    expect(cancelQueue.cancel('req-job-a')).toBe(true);
    expect(cancelQueue.cancel('missing-id')).toBe(false);
    controller.abort();

    const preAbortedController = new AbortController();
    preAbortedController.abort();
    const preAborted = cancelQueue.enqueue({
      lane: 'job',
      op: 'importStep',
      signal: preAbortedController.signal,
      execute: () => 'never',
    });
    cancelGate.resolve();
    await expect(blocker.promise).resolves.toBe('ok');
    await expect(jobA.promise).rejects.toMatchObject({ code: 'cancelled' });
    await expect(jobB.promise).rejects.toMatchObject({ code: 'cancelled' });
    await expect(preAborted.promise).rejects.toMatchObject({ code: 'cancelled' });

    const gate2 = deferred();
    const j1 = cancelQueue.enqueue({
      lane: 'job',
      op: 'exportStep',
      execute: async () => {
        await gate2.promise;
        return '1';
      },
    });
    const j2 = cancelQueue.enqueue({
      lane: 'job',
      op: 'exportStep',
      execute: () => '2',
    });
    expect(cancelQueue.cancelLane('job')).toBe(2);
    gate2.resolve();
    await expect(j1.promise).rejects.toBeInstanceOf(KernelError);
    await expect(j2.promise).rejects.toBeInstanceOf(KernelError);
    expect(cancelQueue.pendingCount()).toBe(0);

    // Structured-clone-safe worker messages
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
