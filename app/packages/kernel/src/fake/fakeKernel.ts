import type { CutFeature, ExtrudeFeature } from '@3da/core';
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
  ImportStepRequest,
  ImportStepResult,
  KernelHandleId,
  KernelMeshData,
  KernelOpKind,
  KernelRequestId,
  KernelRequestLane,
  KernelShapeSummary,
  KernelTaggedFace,
  RebuildRequest,
  RebuildResult,
  TessellateRequest,
  TessellateResult,
} from '../protocol/types';
import {
  createKeepLastGoodState,
  filterActiveFeatures,
  hashFeatureInput,
  isSolidMove,
  type KeepLastGoodState,
} from '../rebuild/helpers';
import {
  applyFakeMove,
  buildFeatureShape,
  getRequiredProfile,
  runVolumeCheck,
} from './featureShapes';
import { applyFakeBoolean, type FakeBooleanCacheEntry } from './booleanShape';
import { applyFakeSplit } from './splitShape';

import { buildFakeExtrudeFaces } from './faceGeometry';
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

function replaceOrAppendShape(
  builtShapes: KernelShapeSummary[],
  feature: ExtrudeFeature | CutFeature,
  nextShape: KernelShapeSummary,
): void {
  if (feature.kind === 'cut') {
    const target = builtShapes.findIndex(
      (s) =>
        feature.targetBodyIds.includes(s.handleId) ||
        (s.featureId !== null && feature.targetBodyIds.includes(s.featureId)),
    );
    if (target >= 0) {
      builtShapes[target] = nextShape;
      return;
    }
    if (builtShapes.length > 0) {
      builtShapes[builtShapes.length - 1] = nextShape;
      return;
    }
  }
  builtShapes.push(nextShape);
}

function skippedFeatureReport(featureId: string): FeatureRebuildReport {
  return {
    featureId,
    status: 'ok',
    skipped: true,
    cached: false,
    handleId: null,
    volumeMm3: null,
  };
}

function replayFakeSplit(
  feature: Extract<RebuildRequest['features'][number], { readonly kind: 'split' }>,
  builtShapes: KernelShapeSummary[],
  cache: Map<string, KernelShapeSummary>,
  prevHash: string,
): { readonly prevHash: string; readonly report: FeatureRebuildReport } {
  const splitKey = `${feature.id}:${hashFeatureInput(feature, undefined, prevHash)}`;
  const { outputs, cached } = applyFakeSplit(feature, builtShapes, cache, splitKey);
  return {
    prevHash: splitKey,
    report: {
      featureId: feature.id,
      status: 'ok',
      skipped: false,
      cached,
      handleId: outputs[0]?.handleId ?? null,
      volumeMm3: outputs.reduce((sum, s) => sum + s.volumeMm3, 0),
    },
  };
}

function executeRebuildFeatures(
  state: FakeKernelState,
  request: RebuildRequest,
  ctx: QueueExecutionContext,
): { readonly builtShapes: KernelShapeSummary[]; readonly reports: FeatureRebuildReport[] } {
  const { active, skippedAfterRollback } = filterActiveFeatures(request.features, request.rollback);
  const builtShapes: KernelShapeSummary[] = [];
  const reports: FeatureRebuildReport[] = [];
  let prevHash = 'root';

  for (let i = 0; i < active.length; i += 1) {
    ctx.throwIfCancelled();
    const feature = active[i];
    if (!feature) continue;
    if (feature.suppressed) {
      reports.push(skippedFeatureReport(feature.id));
      continue;
    }
    if (feature.kind === 'move') {
      const moveKey = `${feature.id}:${hashFeatureInput(feature, undefined, prevHash)}`;
      prevHash = moveKey;
      const moved = isSolidMove(feature)
        ? applyFakeMove(feature, builtShapes, state.rebuildCache, moveKey)
        : 0;
      reports.push({ ...skippedFeatureReport(feature.id), skipped: moved === 0 });
      continue;
    }
    if (feature.kind === 'boolean') {
      const outcome = applyFakeBoolean(
        feature,
        builtShapes,
        state.booleanCache,
        prevHash,
        state.volumeCheck,
      );
      prevHash = outcome.nextHash;
      reports.push(outcome.report);
      ctx.reportProgress((i + 1) / Math.max(1, active.length));
      continue;
    }
    if (feature.kind === 'split') {
      const res = replayFakeSplit(feature, builtShapes, state.rebuildCache, prevHash);
      prevHash = res.prevHash;
      reports.push(res.report);
      ctx.reportProgress((i + 1) / Math.max(1, active.length));
      continue;
    }
    const profile = getRequiredProfile(request.profiles, feature);
    const cacheKey = `${feature.id}:${hashFeatureInput(feature, profile, prevHash)}`;
    prevHash = cacheKey;
    const cachedShape = state.rebuildCache.get(cacheKey);
    const built = cachedShape
      ? { shape: cachedShape, taggedFaces: state.taggedCache.get(cacheKey) }
      : buildFeatureShape(feature, profile, cacheKey, builtShapes, state);
    if (!cachedShape) {
      state.rebuildCache.set(cacheKey, built.shape);
      state.taggedCache.set(cacheKey, built.taggedFaces);
    }
    replaceOrAppendShape(builtShapes, feature, built.shape);
    reports.push({
      featureId: feature.id,
      status: 'ok',
      skipped: false,
      cached: cachedShape !== undefined,
      handleId: built.shape.handleId,
      volumeMm3: built.shape.volumeMm3,
      ...(built.taggedFaces && built.taggedFaces.length > 0
        ? { taggedFaces: built.taggedFaces }
        : {}),
    });
    ctx.reportProgress((i + 1) / Math.max(1, active.length));
  }

  for (const skipped of skippedAfterRollback) {
    reports.push(skippedFeatureReport(skipped.id));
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
  const shape: KernelShapeSummary = {
    handleId: allocHandleId(state),
    featureId: request.featureId ?? null,
    volumeMm3: box.volumeMm3,
    boundingBoxMm: box.boundingBoxMm,
    faceCount: box.faceCount,
    edgeCount: box.edgeCount,
    faces: buildFakeExtrudeFaces(request, box.boundingBoxMm, false),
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
    ),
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
    importStep: (req, opts) =>
      runKernelOp(state, 'job', 'importStep', opts, () => performImportStep(state, req)),
    exportStep: (req, opts) =>
      runKernelOp(state, 'job', 'exportStep', opts, () => performExportStep(state, req)),
    exportMesh: (req, opts) =>
      runKernelOp(state, 'job', 'exportMesh', opts, () => performExportMesh(state, req)),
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
