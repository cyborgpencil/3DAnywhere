import { describe, expect, it, vi } from 'vitest';
import {
  addCamOperationCommand,
  createDocument,
  createDocumentStore,
  type CamOperation,
} from '@3da/core';
import { createJobManager, type ComputeWorkerLike, type ComputeWorkerResponse } from '@3da/compute';
import type { AppRuntime } from '../runtime';
import * as camFeature from './camFeature';
import { buildMultiOpGcodeForDoc, runFinishingJob, runRoughingJob } from './camJobRunners';
import type { CamToolpathResult } from './camFeature';

const SAMPLE_SEG: CamToolpathResult = {
  segments: [
    { start: { x: 0, y: 0, z: 15 }, end: { x: 10, y: 0, z: 8 }, kind: 'feed' },
    { start: { x: 10, y: 0, z: 8 }, end: { x: 10, y: 0, z: 15 }, kind: 'rapid' },
  ],
  cutLengthMm: 12,
  rapidLengthMm: 7,
  estMinutes: 0.2,
  passCount: 1,
};

function makeStubRuntime(): AppRuntime {
  const store = createDocumentStore(createDocument());
  const factory = (): ComputeWorkerLike => {
    const w: ComputeWorkerLike = {
      onmessage: null,
      onerror: null,
      postMessage: (req) => {
        if (req.kind !== 'run') return;
        queueMicrotask(() => {
          w.onmessage?.({
            data: { kind: 'result', id: req.id, output: SAMPLE_SEG },
          } as unknown as MessageEvent<ComputeWorkerResponse>);
        });
      },
      terminate: () => {},
    };
    return w;
  };
  const compute = createJobManager();
  compute.registerWorker(camFeature.CAM_ROUGHING_JOB_KIND, factory);
  compute.registerWorker(camFeature.CAM_FINISHING_JOB_KIND, factory);
  return { store, compute } as unknown as AppRuntime;
}

describe('multi-op roughing + finishing persistence', () => {
  it('keeps op-roughing-1 intact when runFinishingJob adds op-finishing-1 and emits both tools in .nc', async () => {
    const prevWorker = globalThis.Worker;
    Object.defineProperty(globalThis, 'Worker', { value: vi.fn(), configurable: true });
    try {
      const runtime = makeStubRuntime();
      const mod = camFeature;
      const mesh = {
        handleId: 'mesh:relief-1',
        featureId: null,
        mesh: {
          handleId: 'mesh:relief-1',
          positionsMm: new Float32Array([0, 0, 0, 20, 0, 0, 0, 20, 0, 0, 0, 10]),
          indices: new Uint32Array([0, 1, 2, 0, 1, 3]),
          triangleCount: 2,
          normals: new Float32Array(12),
          edges: new Float32Array(0),
          boundingBoxMm: { min: { x: 0, y: 0, z: 0 }, max: { x: 20, y: 20, z: 10 } },
        },
      };

      const roughOut = await runRoughingJob({
        mod,
        runtime,
        meshes: [mesh],
        setupDraft: null,
        roughingDraft: {
          kind: 'pocket-roughing',
          toolId: 'tool-flat-3175',
          stepoverMm: 1.6,
          stepdownMm: 2,
          stockToLeaveMm: 0.3,
          climb: true,
          rampLeadIn: false,
        },
      });
      expect(roughOut).not.toBeNull();

      const finOut = await runFinishingJob({
        mod,
        runtime,
        doc: runtime.store.getDocument(),
        meshes: [mesh],
        setupDraft: null,
        finishingDraft: {
          kind: 'parallel-finishing',
          toolId: 'tool-vbit-30-02',
          stepoverMm: 0.5,
          stepdownMm: 1,
          stockToLeaveMm: 0,
          angleDeg: 0,
        },
        onProgress: () => {},
        opResults: roughOut ? { 'op-roughing-1': roughOut.computed } : {},
      });
      expect(finOut).not.toBeNull();

      const ops: readonly CamOperation[] = runtime.store.getDocument().cam?.operations ?? [];
      expect(ops.map((o) => o.id)).toEqual(['op-roughing-1', 'op-finishing-1']);
      expect(finOut?.gcode).toContain('T11');
      expect(finOut?.gcode).toContain('T12');
    } finally {
      Object.defineProperty(globalThis, 'Worker', { value: prevWorker, configurable: true });
    }
  });

  it('adds op-finishing-1 cleanly when doc.cam is still undefined', async () => {
    const prevWorker = globalThis.Worker;
    Object.defineProperty(globalThis, 'Worker', { value: vi.fn(), configurable: true });
    try {
      const runtime = makeStubRuntime();
      expect(runtime.store.getDocument().cam).toBeUndefined();
      const mod = camFeature;
      const mesh = {
        handleId: 'mesh:body-1',
        featureId: null,
        mesh: {
          handleId: 'mesh:body-1',
          positionsMm: new Float32Array([0, 0, 0, 20, 0, 0, 0, 20, 0, 0, 0, 10]),
          indices: new Uint32Array([0, 1, 2, 0, 1, 3]),
          triangleCount: 2,
          normals: new Float32Array(12),
          edges: new Float32Array(0),
          boundingBoxMm: { min: { x: 0, y: 0, z: 0 }, max: { x: 20, y: 20, z: 10 } },
        },
      };

      const finOut = await runFinishingJob({
        mod,
        runtime,
        doc: runtime.store.getDocument(),
        meshes: [mesh],
        setupDraft: null,
        finishingDraft: null,
        onProgress: () => {},
        opResults: {},
      });
      expect(finOut).not.toBeNull();
      const ops: readonly CamOperation[] = runtime.store.getDocument().cam?.operations ?? [];
      expect(ops.map((o) => o.id)).toEqual(['op-finishing-1']);
    } finally {
      Object.defineProperty(globalThis, 'Worker', { value: prevWorker, configurable: true });
    }
  });

  it('orders roughing -> 3D relief semi-finish -> finishing in multi-op .nc regardless of doc order', () => {
    const runtime = makeStubRuntime();
    const baseOp = {
      suppressed: false,
      targetBodyIds: [],
      stepoverMm: 1,
      stepdownMm: 2,
      stockToLeaveMm: 0,
      climb: true,
      rampLeadIn: false,
    };
    runtime.store.dispatch(
      addCamOperationCommand({
        ...baseOp,
        id: 'op-finishing-1',
        name: '3D parallel-finishing Finishing',
        kind: 'parallel-finishing',
        toolId: 'tool-vbit-30-02',
      }),
    );
    runtime.store.dispatch(
      addCamOperationCommand({
        ...baseOp,
        id: 'op-roughing-1',
        name: '3D Z-Level Roughing',
        kind: 'pocket-roughing',
        toolId: 'tool-flat-3175',
      }),
    );
    runtime.store.dispatch(
      addCamOperationCommand({
        ...baseOp,
        id: 'op-3d-relief-1',
        name: '3D Relief',
        kind: '3d-relief',
        toolId: 'tool-ball-3',
      }),
    );
    const mesh = {
      handleId: 'mesh:relief-1',
      featureId: null,
      mesh: {
        handleId: 'mesh:relief-1',
        positionsMm: new Float32Array([0, 0, 0, 20, 0, 0, 0, 20, 0, 0, 0, 10]),
        indices: new Uint32Array([0, 1, 2, 0, 1, 3]),
        triangleCount: 2,
        normals: new Float32Array(12),
        edges: new Float32Array(0),
        boundingBoxMm: { min: { x: 0, y: 0, z: 0 }, max: { x: 20, y: 20, z: 10 } },
      },
    };
    const nc = buildMultiOpGcodeForDoc({
      mod: camFeature,
      runtime,
      meshes: [mesh],
      setupDraft: null,
      opResults: {
        'op-finishing-1': SAMPLE_SEG,
        'op-roughing-1': SAMPLE_SEG,
        'op-3d-relief-1': SAMPLE_SEG,
      },
    });
    const idxT11 = nc.search(/T11 M6|M6 T11/);
    const idxT2 = nc.search(/T2 M6|M6 T2/);
    const idxT12 = nc.search(/T12 M6|M6 T12/);
    expect(idxT11).toBeGreaterThanOrEqual(0);
    expect(idxT2).toBeGreaterThan(idxT11);
    expect(idxT12).toBeGreaterThan(idxT2);
  });
});
