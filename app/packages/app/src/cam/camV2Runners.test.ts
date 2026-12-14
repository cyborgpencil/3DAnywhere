import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createDocument,
  createDocumentStore,
  resetFeatureFlags,
  setFeatureFlagOverride,
} from '@3da/core';
import { createJobManager, type ComputeWorkerLike, type ComputeWorkerResponse } from '@3da/compute';
import type { AppRuntime } from '../runtime';
import { canAttemptCamSimGpuWorker, runStockSimJob } from './camV2Runners';
import * as camFeature from './camFeature';
import type { StockSimulationResult } from './camFeature';

const FAKE_RESULT: StockSimulationResult = {
  stockMesh: { positions: new Float32Array([0, 0, 0]), indices: new Uint32Array([0, 0, 0]) },
  removedPct: 12.5,
  rapidCollisions: 0,
  gouges: 0,
  fixtureCollisions: 0,
  stickoutWarnings: 0,
  stepsSimulated: 4,
  warnings: [],
  heightfield: {
    nx: 16,
    ny: 16,
    dx: 1,
    dy: 1,
    heights: new Float32Array(16 * 16).fill(10),
    gougeMask: new Uint8Array(16 * 16),
    dirtyRect: null,
  },
  downsampled: false,
  cellSizeMm: 1,
};

function makeFakeWorker(
  handler: (input: unknown, id: number, worker: ComputeWorkerLike) => void,
): () => ComputeWorkerLike {
  return () => {
    const w: ComputeWorkerLike = {
      onmessage: null,
      onerror: null,
      postMessage: (req) => {
        if (req.kind !== 'run') return;
        queueMicrotask(() => {
          handler(req.input, req.id, w);
        });
      },
      terminate: () => {},
    };
    return w;
  };
}

function makeTestRuntime(): AppRuntime {
  const store = createDocumentStore(createDocument());
  return { store, compute: createJobManager() } as unknown as AppRuntime;
}

function withMockGlobals<T>(
  patches: { readonly Worker?: unknown; readonly OffscreenCanvas?: unknown },
  fn: () => Promise<T>,
): Promise<T> {
  const g = globalThis as { Worker?: unknown; OffscreenCanvas?: unknown };
  const hadWorker = 'Worker' in g;
  const origWorker = g.Worker;
  const hadOffscreen = 'OffscreenCanvas' in g;
  const origOffscreen = g.OffscreenCanvas;
  if ('Worker' in patches) {
    Object.defineProperty(g, 'Worker', { value: patches.Worker, configurable: true });
  }
  if ('OffscreenCanvas' in patches) {
    Object.defineProperty(g, 'OffscreenCanvas', {
      value: patches.OffscreenCanvas,
      configurable: true,
    });
  }
  return fn().finally(() => {
    if (hadWorker) Object.defineProperty(g, 'Worker', { value: origWorker, configurable: true });
    else delete g.Worker;
    if (hadOffscreen) {
      Object.defineProperty(g, 'OffscreenCanvas', { value: origOffscreen, configurable: true });
    } else {
      delete g.OffscreenCanvas;
    }
  });
}

function emitResult(w: ComputeWorkerLike, output: StockSimulationResult, id: number): void {
  const event = {
    data: { kind: 'result', id, output },
  } as unknown as MessageEvent<ComputeWorkerResponse>;
  w.onmessage?.(event);
}

function emitError(w: ComputeWorkerLike, message: string, id: number): void {
  const event = {
    data: { kind: 'error', id, message },
  } as unknown as MessageEvent<ComputeWorkerResponse>;
  w.onmessage?.(event);
}

describe('runStockSimJob C37 GPU worker selection & fallback', () => {
  afterEach(() => {
    resetFeatureFlags();
    vi.restoreAllMocks();
  });

  it('routes to CPU worker by default when camSimWorker is false', async () => {
    const runtime = makeTestRuntime();
    runtime.compute.registerWorker(
      camFeature.CAM_SIMULATE_JOB_KIND,
      makeFakeWorker((_in, id, w) => {
        emitResult(w, { ...FAKE_RESULT, simBackend: 'cpu-worker' }, id);
      }),
    );

    await withMockGlobals({ Worker: function MockWorker() {} }, async () => {
      const res = await runStockSimJob({
        mod: camFeature,
        runtime,
        meshes: [],
        setupDraft: camFeature.DEFAULT_CAM_SETUP,
        toolId: camFeature.DEFAULT_CAM_TOOLS[0]?.id ?? 'tool-flat-6',
        segments: [{ start: { x: 0, y: 0, z: 5 }, end: { x: 5, y: 0, z: 5 }, kind: 'feed' }],
        progress01: 1,
      });
      expect(res?.simBackend).toBe('cpu-worker');
    });
    runtime.compute.dispose();
  });

  it('routes to GPU worker when camSimWorker=true & OffscreenCanvas exists and succeeds', async () => {
    setFeatureFlagOverride('camSimWorker', true);
    const runtime = makeTestRuntime();
    runtime.compute.registerWorker(
      camFeature.CAM_SIMULATE_GPU_JOB_KIND,
      makeFakeWorker((_in, id, w) => {
        emitResult(w, { ...FAKE_RESULT, simBackend: 'webgl2-worker' }, id);
      }),
    );

    await withMockGlobals(
      { Worker: function MockWorker() {}, OffscreenCanvas: function MockOffscreenCanvas() {} },
      async () => {
        const res = await runStockSimJob({
          mod: camFeature,
          runtime,
          meshes: [],
          setupDraft: camFeature.DEFAULT_CAM_SETUP,
          toolId: camFeature.DEFAULT_CAM_TOOLS[0]?.id ?? 'tool-flat-6',
          segments: [{ start: { x: 0, y: 0, z: 5 }, end: { x: 5, y: 0, z: 5 }, kind: 'feed' }],
          progress01: 1,
        });
        expect(res?.simBackend).toBe('webgl2-worker');
      },
    );
    runtime.compute.dispose();
  });

  it('uses GPU worker when camSimWorker=true & OffscreenCanvas exists, and falls back when GPU fails', async () => {
    setFeatureFlagOverride('camSimWorker', true);
    expect(canAttemptCamSimGpuWorker({ Worker: () => {}, OffscreenCanvas: undefined })).toBe(false);
    expect(canAttemptCamSimGpuWorker({ Worker: () => {}, OffscreenCanvas: () => {} })).toBe(true);

    const runtime = makeTestRuntime();
    runtime.compute.registerWorker(
      camFeature.CAM_SIMULATE_GPU_JOB_KIND,
      makeFakeWorker((_in, id, w) => {
        emitError(w, 'No WebGL2 in headless test', id);
      }),
    );
    runtime.compute.registerWorker(
      camFeature.CAM_SIMULATE_JOB_KIND,
      makeFakeWorker((_in, id, w) => {
        emitResult(w, { ...FAKE_RESULT, simBackend: 'cpu-worker' }, id);
      }),
    );

    await withMockGlobals(
      { Worker: function MockWorker() {}, OffscreenCanvas: function MockOffscreenCanvas() {} },
      async () => {
        const res = await runStockSimJob({
          mod: camFeature,
          runtime,
          meshes: [],
          setupDraft: camFeature.DEFAULT_CAM_SETUP,
          toolId: camFeature.DEFAULT_CAM_TOOLS[0]?.id ?? 'tool-flat-6',
          segments: [{ start: { x: 0, y: 0, z: 5 }, end: { x: 5, y: 0, z: 5 }, kind: 'feed' }],
          progress01: 1,
        });
        expect(res?.simBackend).toBe('main-thread-fallback');
      },
    );
    runtime.compute.dispose();
  });
});
