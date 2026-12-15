import type { NodeId } from '@3da/core';
import {
  defaultVolumeSanityCheck,
  isKernelError,
  KernelError,
  type Kernel,
  type KernelCallOptions,
  type VolumeSanityCheck,
} from '../api/types';
import {
  createKernelRequestQueue,
  type KernelRequestQueue,
  type QueueExecutionContext,
} from '../protocol/requestQueue';
import type {
  BooleanRequest,
  BooleanResult,
  ExportMeshRequest,
  ExportMeshResult,
  ExportStepRequest,
  ExportStepResult,
  ExtrudeRequest,
  ExtrudeResult,
  FeatureRebuildReport,
  ImportIgesRequest,
  ImportIgesResult,
  ImportStepRequest,
  ImportStepResult,
  KernelHandleId,
  KernelMeshData,
  KernelOpKind,
  KernelRequestId,
  KernelRequestLane,
  KernelShapeSummary,
  KernelTaggedFace,
  MeasureElementRequest,
  MeasureElementResult,
  RebuildRequest,
  RebuildResult,
  TessellateBatchRequest,
  TessellateBatchResult,
  TessellateRequest,
  TessellateResult,
} from '../protocol/types';
import {
  createKeepLastGoodState,
  filterActiveFeatures,
  type KeepLastGoodState,
} from '../rebuild/helpers';
import type { FakeBooleanCacheEntry } from './booleanShape';
import { fakeSkippedReport, replayFakeActiveFeature } from './fakeRebuildFeatures';
import { runVolumeCheck } from './featureShapes';
import { buildFakeBoxEdges, buildFakeExtrudeFaces } from './faceGeometry';
import { measureElementFromTessellation } from '../rebuild/measureTessellation';
import {
  computeBooleanBox,
  computeExtrudeBox,
  decodeFakeStep,
  encodeFakeMesh,
  encodeFakeStep,
  tessellateBox,
} from './geometry';

export type FakeKernelHookMeta = {
  readonly requestId: KernelRequestId;
  readonly lane: KernelRequestLane;
  readonly op: KernelOpKind;
};

export type FakeKernelOptions = {
  readonly volumeSanityCheck?: VolumeSanityCheck | undefined;
  readonly beforeExecute?: ((meta: FakeKernelHookMeta) => Promise<void> | void) | undefined;
};

type FakeKernelState = {
  nextShapeId: number;
  readonly shapes: Map<KernelHandleId, KernelShapeSummary>;
  readonly lastGoodShapes: Map<KernelHandleId, KernelShapeSummary>;
  readonly rebuildCache: Map<string, KernelShapeSummary>;
  readonly booleanCache: Map<string, FakeBooleanCacheEntry>;
  readonly taggedCache: Map<string, readonly KernelTaggedFace[] | undefined>;
  readonly lastGoodRebuild: KeepLastGoodState<RebuildResult>;
  readonly volumeCheck: VolumeSanityCheck;
  readonly queue: KernelRequestQueue;
  readonly beforeExecute?: ((meta: FakeKernelHookMeta) => Promise<void> | void) | undefined;
};

function allocHandleId(state: FakeKernelState): KernelHandleId {
  state.nextShapeId += 1;
  return `fake-shape-${String(state.nextShapeId)}`;
}

function executeRebuildFeatures(
  state: FakeKernelState,
  request: RebuildRequest,
  ctx: QueueExecutionContext,
): { readonly builtShapes: KernelShapeSummary[]; readonly reports: FeatureRebuildReport[] } {
  const { active, skippedAfterRollback } = filterActiveFeatures(request.features, request.rollback);
  const builtShapes: KernelShapeSummary[] = [];
  const reports: FeatureRebuildReport[] = [];
  const featureFaces = new Map<NodeId, readonly KernelTaggedFace[]>();
  const lineage = new Map<NodeId, Set<NodeId>>();
  let prevHash = 'root';

  for (let i = 0; i < active.length; i += 1) {
    ctx.throwIfCancelled();
    const feature = active[i];
    if (!feature) continue;
    if (feature.suppressed) {
      reports.push(fakeSkippedReport(feature.id));
      continue;
    }
    const step = replayFakeActiveFeature({
      state,
      feature,
      activeFeatures: active,
      axes: request.axes,
      profiles: request.profiles,
      points: request.points,
      builtShapes,
      featureFaces,
      lineage,
      prevHash,
    });
    prevHash = step.cacheKey;
    reports.push(step.report);
    if (feature.kind !== 'move') {
      ctx.reportProgress((i + 1) / Math.max(1, active.length));
    }
  }

  for (const skipped of skippedAfterRollback) {
    reports.push(fakeSkippedReport(skipped.id));
  }
  return { builtShapes, reports };
}

function createRollbackResult(state: FakeKernelState, error: KernelError): RebuildResult {
  const lastGood = state.lastGoodRebuild.get();
  if (lastGood) {
    state.shapes.clear();
    for (const [id, shape] of state.lastGoodShapes) {
      state.shapes.set(id, shape);
    }
  }
  const failedReport: FeatureRebuildReport | null =
    error.featureId !== undefined
      ? {
          featureId: error.featureId,
          status: 'failed',
          skipped: false,
          cached: false,
          handleId: null,
          volumeMm3: null,
          message: error.message,
        }
      : null;
  const featureReports: FeatureRebuildReport[] = lastGood
    ? failedReport
      ? [
          ...lastGood.featureReports.filter((r) => r.featureId !== failedReport.featureId),
          failedReport,
        ]
      : [...lastGood.featureReports]
    : failedReport
      ? [failedReport]
      : [];
  return {
    status: 'rolled-back',
    shapes: lastGood?.shapes ?? [],
    featureReports,
    rolledBackToLastGood: lastGood !== null,
    error: error.toPayload(),
  };
}

function runKernelOp<T>(
  state: FakeKernelState,
  defaultLane: KernelRequestLane,
  op: KernelOpKind,
  callOptions: KernelCallOptions | undefined,
  fn: (ctx: QueueExecutionContext) => T,
): Promise<T> {
  const lane = callOptions?.lane ?? defaultLane;
  const { promise } = state.queue.enqueue({
    lane,
    op,
    requestId: callOptions?.requestId,
    signal: callOptions?.signal,
    onProgress: callOptions?.onProgress,
    execute: async (ctx) => {
      ctx.throwIfCancelled();
      ctx.reportProgress(0);
      if (state.beforeExecute) {
        await state.beforeExecute({ requestId: ctx.requestId, lane: ctx.lane, op: ctx.op });
      }
      ctx.throwIfCancelled();
      const result = fn(ctx);
      ctx.throwIfCancelled();
      ctx.reportProgress(1);
      return result;
    },
  });
  return promise;
}

function performExtrude(state: FakeKernelState, request: ExtrudeRequest): ExtrudeResult {
  const box = computeExtrudeBox(request);
  runVolumeCheck(
    state.volumeCheck,
    {
      op: 'extrude',
      featureId: request.featureId ?? null,
      volumeBeforeMm3: 0,
      volumeAfterMm3: box.volumeMm3,
    },
    request.featureId,
  );
  const extrudeFaces = buildFakeExtrudeFaces(request, box.boundingBoxMm, false);
  const shape: KernelShapeSummary = {
    handleId: allocHandleId(state),
    featureId: request.featureId ?? null,
    volumeMm3: box.volumeMm3,
    boundingBoxMm: box.boundingBoxMm,
    faceCount: box.faceCount,
    edgeCount: box.edgeCount,
    faces: extrudeFaces,
    edges: buildFakeBoxEdges(extrudeFaces, request.featureId ?? null),
  };
  state.shapes.set(shape.handleId, shape);
  return { shape };
}

function performBoolean(state: FakeKernelState, request: BooleanRequest): BooleanResult {
  const target = state.shapes.get(request.targetHandleId);
  const tool = state.shapes.get(request.toolHandleId);
  if (!target || !tool) {
    throw new KernelError('not-found', 'Boolean target or tool shape handle not found.');
  }
  const computed = computeBooleanBox(request.op, target, tool);
  runVolumeCheck(
    state.volumeCheck,
    {
      op: 'boolean',
      booleanOp: request.op,
      featureId: request.featureId ?? null,
      volumeBeforeMm3: target.volumeMm3,
      volumeAfterMm3: computed.volumeMm3,
    },
    request.featureId,
  );
  const shape: KernelShapeSummary = {
    handleId: allocHandleId(state),
    featureId: request.featureId ?? null,
    volumeMm3: computed.volumeMm3,
    boundingBoxMm: computed.boundingBoxMm,
    faceCount: target.faceCount + 2,
    edgeCount: target.edgeCount + 4,
  };
  state.shapes.set(shape.handleId, shape);
  return { shape, volumeBeforeMm3: target.volumeMm3, volumeAfterMm3: computed.volumeMm3 };
}

function performRebuild(
  state: FakeKernelState,
  request: RebuildRequest,
  ctx: QueueExecutionContext,
): RebuildResult {
  try {
    const { builtShapes, reports } = executeRebuildFeatures(state, request, ctx);
    ctx.throwIfCancelled();
    const result: RebuildResult = {
      status: 'ok',
      shapes: builtShapes,
      featureReports: reports,
      rolledBackToLastGood: false,
    };
    if (ctx.lane !== 'preview') {
      state.shapes.clear();
      state.lastGoodShapes.clear();
      for (const shape of builtShapes) {
        state.shapes.set(shape.handleId, shape);
        state.lastGoodShapes.set(shape.handleId, shape);
      }
      state.lastGoodRebuild.commit(result);
    } else {
      for (const shape of builtShapes) {
        state.shapes.set(shape.handleId, shape);
      }
    }
    return result;
  } catch (err) {
    if (isKernelError(err) && (err.code === 'cancelled' || err.code === 'superseded')) {
      throw err;
    }
    const kernelErr = isKernelError(err)
      ? err
      : new KernelError('rebuild-failed', err instanceof Error ? err.message : String(err));
    return createRollbackResult(state, kernelErr);
  }
}

function performTessellate(state: FakeKernelState, request: TessellateRequest): TessellateResult {
  const shape = state.shapes.get(request.handleId);
  if (!shape) {
    throw new KernelError('not-found', `Shape "${request.handleId}" not found.`);
  }
  return {
    mesh: tessellateBox(
      shape.handleId,
      shape.boundingBoxMm,
      request.quality ?? 'standard',
      shape.faces,
      shape.edges,
    ),
  };
}

function performTessellateBatch(
  state: FakeKernelState,
  request: TessellateBatchRequest,
): TessellateBatchResult {
  return {
    meshes: request.items.map((item) => performTessellate(state, item).mesh),
  };
}

function performImportStep(state: FakeKernelState, request: ImportStepRequest): ImportStepResult {
  const decoded = decodeFakeStep(request.bytes);
  const imported: KernelShapeSummary[] = decoded.map((item) => {
    const handleId = allocHandleId(state);
    const summary: KernelShapeSummary = { ...item, handleId };
    state.shapes.set(handleId, summary);
    return summary;
  });
  return { shapes: imported };
}

function performImportIges(state: FakeKernelState, request: ImportIgesRequest): ImportIgesResult {
  if (request.bytes.byteLength === 0) {
    throw new KernelError('invalid-input', 'The IGES file is empty.');
  }
  const decoded = decodeFakeStep(request.bytes);
  const imported: KernelShapeSummary[] = decoded.map((item) => {
    const handleId = allocHandleId(state);
    const summary: KernelShapeSummary = { ...item, handleId };
    state.shapes.set(handleId, summary);
    return summary;
  });
  return { shapes: imported };
}

function performExportStep(state: FakeKernelState, request: ExportStepRequest): ExportStepResult {
  if (request.handleIds.length === 0) {
    throw new KernelError('invalid-input', 'At least one handle is required to export STEP.');
  }
  const selected = request.handleIds.map((id) => {
    const shape = state.shapes.get(id);
    if (!shape) {
      throw new KernelError('not-found', `Shape "${id}" not found for STEP export.`);
    }
    return shape;
  });
  return { bytes: encodeFakeStep(selected) };
}

function performExportMesh(state: FakeKernelState, request: ExportMeshRequest): ExportMeshResult {
  if (request.handleIds.length === 0) {
    throw new KernelError('invalid-input', 'At least one handle is required to export mesh.');
  }
  const meshes: KernelMeshData[] = request.handleIds.map((id) => {
    const shape = state.shapes.get(id);
    if (!shape) {
      throw new KernelError('not-found', `Shape "${id}" not found for mesh export.`);
    }
    return tessellateBox(shape.handleId, shape.boundingBoxMm, request.quality ?? 'standard');
  });
  const encoded = encodeFakeMesh(meshes, request.format);
  return { format: request.format, bytes: encoded.bytes, triangleCount: encoded.triangleCount };
}

function performMeasureElement(
  state: FakeKernelState,
  request: MeasureElementRequest,
): MeasureElementResult {
  const shape = state.shapes.get(request.handleId);
  if (!shape) {
    throw new KernelError('not-found', `Shape "${request.handleId}" not found for measurement.`);
  }
  const mesh = tessellateBox(
    shape.handleId,
    shape.boundingBoxMm,
    'standard',
    shape.faces,
    shape.edges,
  );
  const measured = measureElementFromTessellation(mesh, request);
  return { ...measured, approximate: false };
}

/** Creates an instant, deterministic stand-in Kernel implementation for tool and UI tests. */
export function createFakeKernel(options?: FakeKernelOptions): Kernel {
  const state: FakeKernelState = {
    nextShapeId: 0,
    shapes: new Map(),
    lastGoodShapes: new Map(),
    rebuildCache: new Map(),
    booleanCache: new Map(),
    taggedCache: new Map(),
    lastGoodRebuild: createKeepLastGoodState<RebuildResult>(),
    volumeCheck: options?.volumeSanityCheck ?? defaultVolumeSanityCheck,
    queue: createKernelRequestQueue(),
    beforeExecute: options?.beforeExecute,
  };

  return {
    extrude: (req, opts) =>
      runKernelOp(state, 'commit', 'extrude', opts, () => performExtrude(state, req)),
    boolean: (req, opts) =>
      runKernelOp(state, 'commit', 'boolean', opts, () => performBoolean(state, req)),
    rebuild: (req, opts) =>
      runKernelOp(state, 'commit', 'rebuild', opts, (ctx) => performRebuild(state, req, ctx)),
    tessellate: (req, opts) =>
      runKernelOp(state, 'preview', 'tessellate', opts, () => performTessellate(state, req)),
    tessellateBatch: (req, opts) =>
      runKernelOp(state, 'preview', 'tessellateBatch', opts, () =>
        performTessellateBatch(state, req),
      ),
    importStep: (req, opts) =>
      runKernelOp(state, 'job', 'importStep', opts, () => performImportStep(state, req)),
    importIges: (req, opts) =>
      runKernelOp(state, 'job', 'importIges', opts, () => performImportIges(state, req)),
    exportStep: (req, opts) =>
      runKernelOp(state, 'job', 'exportStep', opts, () => performExportStep(state, req)),
    exportMesh: (req, opts) =>
      runKernelOp(state, 'job', 'exportMesh', opts, () => performExportMesh(state, req)),
    measureElement: (req, opts) =>
      runKernelOp(state, 'job', 'measureElement', opts, () => performMeasureElement(state, req)),
    cancel: (requestId) => state.queue.cancel(requestId),
    cancelLane: (lane) => state.queue.cancelLane(lane),
    getLastGoodRebuild: () => state.lastGoodRebuild.get(),
    dispose: () => {
      state.queue.cancelAll();
      state.shapes.clear();
      state.lastGoodShapes.clear();
      state.rebuildCache.clear();
      state.taggedCache.clear();
      state.lastGoodRebuild.clear();
    },
  };
}
