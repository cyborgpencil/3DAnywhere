import { afterEach, describe, expect, it, vi } from 'vitest';
import { measureVolume, setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import type { KernelProfile2D } from '../protocol/types';
import type { SpikeWorkerRequest, SpikeWorkerResponse } from '../protocol/spikeTypes';
import { createExtrudedSolid } from '../occt-worker/solidGeometry';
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

    // Real OCCT WASM: extrude 30 x 20 rect with centred 10 mm 24-gon circle hole (10 mm deep)
    setOC(await initOpenCascade());
    const circlePts = Array.from({ length: 24 }, (_, i) => {
      const a = (i / 24) * Math.PI * 2;
      return {
        x: Math.round((15 + 5 * Math.cos(a)) * 100) / 100,
        y: Math.round((10 + 5 * Math.sin(a)) * 100) / 100,
      };
    });
    const polyArea = (pts: readonly { x: number; y: number }[]): number => {
      let acc = 0;
      for (let i = 0; i < pts.length; i += 1) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        if (a && b) acc += a.x * b.y - b.x * a.y;
      }
      return Math.abs(acc / 2);
    };
    const rectPts = [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 20 },
      { x: 0, y: 20 },
    ];
    const expectedVol = (polyArea(rectPts) - polyArea(circlePts)) * 10;
    const holedProfile: KernelProfile2D = {
      id: 'occt-holed',
      closed: true,
      boundsMm: { minX: 0, minY: 0, maxX: 30, maxY: 20 },
      loopsMm: [{ pointsMm: rectPts, holesMm: [circlePts] }],
    };

    const posSolid = createExtrudedSolid({
      profile: holedProfile,
      distanceMm: 10,
      direction: 'positive',
    });
    const posVol = measureVolume(posSolid);
    expect(Math.abs(posVol - expectedVol) / expectedVol).toBeLessThan(0.001);
    expect(posSolid.faces.length).toBe(4 + 24 + 2);
    expect(posSolid.boundingBox.bounds).toEqual([
      [0, 0, 0],
      [30, 20, 10],
    ]);

    const symSolid = createExtrudedSolid({
      profile: holedProfile,
      distanceMm: 10,
      direction: 'symmetric',
    });
    expect(Math.abs(measureVolume(symSolid) - expectedVol) / expectedVol).toBeLessThan(0.001);
    expect(symSolid.faces.length).toBe(4 + 24 + 2);
    expect(symSolid.boundingBox.bounds).toEqual([
      [0, 0, -5],
      [30, 20, 5],
    ]);

    const blockSolid = createExtrudedSolid({
      profile: {
        id: 'occt-block',
        closed: true,
        boundsMm: { minX: -5, minY: -5, maxX: 35, maxY: 25 },
        loopsMm: [
          {
            pointsMm: [
              { x: -5, y: -5 },
              { x: 35, y: -5 },
              { x: 35, y: 25 },
              { x: -5, y: 25 },
            ],
          },
        ],
      },
      distanceMm: 10,
      direction: 'positive',
    });
    const cutSolid = blockSolid.cut(posSolid);
    expect(Math.abs(measureVolume(cutSolid) - (12000 - posVol)) / 12000).toBeLessThan(0.001);
    cutSolid.delete();
    blockSolid.delete();
    symSolid.delete();
    posSolid.delete();
  }, 30_000);
});
