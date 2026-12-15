import { describe, expect, it } from 'vitest';
import type { SpikeWorkerRequest, SpikeWorkerResponse } from '../protocol/spikeTypes';
import type { KernelWorkerRequestMessage, KernelWorkerResponseMessage } from '../protocol/types';
import { createOcctAppKernel } from './occtAppKernel';

class ReplayFakeWorker {
  onmessage:
    ((event: MessageEvent<SpikeWorkerResponse | KernelWorkerResponseMessage>) => void) | null =
    null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent<unknown>) => void) | null = null;
  readonly ops: string[] = [];
  private replySeq = 0;

  postMessage(message: SpikeWorkerRequest | KernelWorkerRequestMessage): void {
    if (message.kind !== 'request') return;
    this.ops.push(message.op);
    if (message.op === 'init') {
      queueMicrotask(() => {
        this.onmessage?.({
          data: {
            kind: 'result',
            requestId: message.requestId,
            op: 'init',
            payload: { totalMs: 1, fetchMs: 1, compileMs: 0, initMs: 0, wasmBytes: 1 },
          },
        } as unknown as MessageEvent<SpikeWorkerResponse>);
      });
      return;
    }
    if (!('lane' in message)) return;
    this.onRequest?.(message);
  }

  onRequest?: (msg: Extract<KernelWorkerRequestMessage, { kind: 'request' }>) => void;

  replyOkRebuild(requestId: string): void {
    this.replySeq += 1;
    this.onmessage?.({
      data: {
        kind: 'result',
        requestId,
        op: 'rebuild',
        wasmHeapBytes: 1024,
        payload: {
          status: 'ok',
          shapes: [],
          featureReports: [],
          rolledBackToLastGood: false,
        },
      },
    } as unknown as MessageEvent<KernelWorkerResponseMessage>);
  }

  replyTessellate(requestId: string): void {
    this.onmessage?.({
      data: {
        kind: 'result',
        requestId,
        op: 'tessellate',
        wasmHeapBytes: 1024,
        payload: {
          mesh: {
            positionsMm: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
            normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
            indices: new Uint32Array([0, 1, 2]),
            faceRanges: [],
            edgeGroups: [],
          },
        },
      },
    } as unknown as MessageEvent<KernelWorkerResponseMessage>);
  }

  terminate(): void {
    // no-op
  }
}

describe('createOcctAppKernel supervisor replay', () => {
  it('replays lastCommittedRebuild on the respawned worker before retrying tessellate', async () => {
    const workers: ReplayFakeWorker[] = [];
    const kernel = createOcctAppKernel({
      supervisorEnabled: true,
      createWorker: () => {
        const w = new ReplayFakeWorker();
        const workerIndex = workers.length;
        workers.push(w);
        w.onRequest = (msg) => {
          queueMicrotask(() => {
            if (msg.op === 'rebuild') {
              w.replyOkRebuild(msg.requestId);
              return;
            }
            if (msg.op === 'tessellate' && workerIndex === 0) {
              w.onerror?.({ message: 'worker OOM' } as ErrorEvent);
              return;
            }
            if (msg.op === 'tessellate') {
              w.replyTessellate(msg.requestId);
            }
          });
        };
        return w as unknown as Worker;
      },
    });

    await kernel.rebuild(
      { features: [], profiles: {}, planes: {}, axes: {}, points: {} },
      { lane: 'commit' },
    );
    const tess = await kernel.tessellate({ handleId: 'occt-1', quality: 'standard' });
    expect(tess.mesh.indices).toHaveLength(3);
    expect(workers).toHaveLength(2);
    expect(workers[1]?.ops).toEqual(['init', 'rebuild', 'tessellate']);
    expect(kernel.getSupervisorSnapshot().restartCount).toBe(1);
    kernel.dispose();
  });
});
