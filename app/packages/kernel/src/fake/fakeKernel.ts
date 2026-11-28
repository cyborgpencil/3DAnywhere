import type { CutFeature, ExtrudeFeature, Feature, NodeId } from '@3da/core';
import {
  defaultVolumeSanityCheck,
  isKernelError,
  KernelError,
  type Kernel,
  type KernelCallOptions,
  type VolumeCheckContext,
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
  KernelProfile2D,
  KernelRequestId,
  KernelRequestLane,
  KernelShapeSummary,
  RebuildRequest,
  RebuildResult,
  TessellateRequest,
  TessellateResult,
} from '../protocol/types';
import {
  createKeepLastGoodState,
  filterActiveFeatures,
  hashFeatureInput,
  type KeepLastGoodState,
} from '../rebuild/helpers';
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
  readonly lastGoodRebuild: KeepLastGoodState<RebuildResult>;
  readonly volumeCheck: VolumeSanityCheck;
  readonly queue: KernelRequestQueue;
  readonly beforeExecute?: ((meta: FakeKernelHookMeta) => Promise<void> | void) | undefined;
};

function allocHandleId(state: FakeKernelState): KernelHandleId {
  state.nextShapeId += 1;
  return `fake-shape-${String(state.nextShapeId)}`;
}

function runVolumeCheck(
  checker: VolumeSanityCheck,
  ctx: VolumeCheckContext,
  featureId?: NodeId,
): void {
  const result = checker(ctx);
  if (!result.ok) {
    throw new KernelError('volume-check-failed', result.reason, featureId);
  }
}

function getRequiredProfile(
  profiles: Readonly<Record<NodeId, KernelProfile2D>>,
  feature: ExtrudeFeature | CutFeature,
): KernelProfile2D {
  const key = feature.profileId ?? feature.sketchId;
  const profile = profiles[key] ?? profiles[feature.sketchId];
  if (!profile) {
    throw new KernelError(
      'not-found',
      `Profile "${key}" not found for feature "${feature.id}".`,
      feature.id,
    );
  }
  return profile;
}

function resolveCutTarget(
  feature: CutFeature,
  builtShapes: readonly KernelShapeSummary[],
  liveShapes: ReadonlyMap<KernelHandleId, KernelShapeSummary>,
): KernelShapeSummary {
  for (const targetId of feature.targetBodyIds) {
    const inBuilt = builtShapes.find((s) => s.handleId === targetId || s.featureId === targetId);
    if (inBuilt) {
      return inBuilt;
    }
    const inLive = liveShapes.get(targetId);
    if (inLive) {
      return inLive;
    }
  }
  const latest = builtShapes[builtShapes.length - 1];
  if (!latest) {
    throw new KernelError(
      'not-found',
      `Cut feature "${feature.id}" has no target body.`,
      feature.id,
    );
  }
  return latest;
}

function replaceOrAppendShape(
  builtShapes: KernelShapeSummary[],
  feature: Feature,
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

function buildFeatureShape(
  feature: Feature,
  profile: KernelProfile2D,
  cacheKey: string,
  builtShapes: readonly KernelShapeSummary[],
  state: FakeKernelState,
): KernelShapeSummary {
  const handleId = `fake-rebuild-${feature.id}-${cacheKey.slice(-8)}`;
  const toolBox = computeExtrudeBox({
    profile,
    distanceMm: feature.distanceMm,
    direction: feature.direction,
    featureId: feature.id,
  });
  if (feature.kind === 'extrude') {
    runVolumeCheck(
      state.volumeCheck,
      {
        op: 'extrude',
        featureId: feature.id,
        volumeBeforeMm3: 0,
        volumeAfterMm3: toolBox.volumeMm3,
      },
      feature.id,
    );
    return {
      handleId,
      featureId: feature.id,
      volumeMm3: toolBox.volumeMm3,
      boundingBoxMm: toolBox.boundingBoxMm,
      faceCount: toolBox.faceCount,
      edgeCount: toolBox.edgeCount,
    };
  }

  const target = resolveCutTarget(feature, builtShapes, state.shapes);
  const toolSummary: KernelShapeSummary = {
    handleId: `${handleId}-tool`,
    featureId: feature.id,
    volumeMm3: toolBox.volumeMm3,
    boundingBoxMm: toolBox.boundingBoxMm,
    faceCount: toolBox.faceCount,
    edgeCount: toolBox.edgeCount,
  };
  const cutResult = computeBooleanBox('cut', target, toolSummary);
  runVolumeCheck(
    state.volumeCheck,
    {
      op: 'boolean',
      booleanOp: 'cut',
      featureId: feature.id,
      volumeBeforeMm3: target.volumeMm3,
      volumeAfterMm3: cutResult.volumeMm3,
    },
    feature.id,
  );
  return {
    handleId,
    featureId: feature.id,
    volumeMm3: cutResult.volumeMm3,
    boundingBoxMm: cutResult.boundingBoxMm,
    faceCount: target.faceCount + 4,
    edgeCount: target.edgeCount + 8,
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
    if (!feature) {
      continue;
    }
    if (feature.suppressed) {
      reports.push({
        featureId: feature.id,
        status: 'ok',
        skipped: true,
        cached: false,
        handleId: null,
        volumeMm3: null,
      });
      continue;
    }
    const profile = getRequiredProfile(request.profiles, feature);
    const cacheKey = `${feature.id}:${hashFeatureInput(feature, profile, prevHash)}`;
    prevHash = cacheKey;
    const cachedShape = state.rebuildCache.get(cacheKey);
    const shape = cachedShape ?? buildFeatureShape(feature, profile, cacheKey, builtShapes, state);
    if (!cachedShape) {
      state.rebuildCache.set(cacheKey, shape);
    }
    replaceOrAppendShape(builtShapes, feature, shape);
    reports.push({
      featureId: feature.id,
      status: 'ok',
      skipped: false,
      cached: cachedShape !== undefined,
      handleId: shape.handleId,
      volumeMm3: shape.volumeMm3,
    });
    ctx.reportProgress((i + 1) / Math.max(1, active.length));
  }

  for (const skipped of skippedAfterRollback) {
    reports.push({
      featureId: skipped.id,
      status: 'ok',
      skipped: true,
      cached: false,
      handleId: null,
      volumeMm3: null,
    });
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
  const featureReports: FeatureRebuildReport[] =
    error.featureId !== undefined
      ? [
          {
            featureId: error.featureId,
            status: 'failed',
            skipped: false,
            cached: false,
            handleId: null,
            volumeMm3: null,
            message: error.message,
          },
        ]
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
    mesh: tessellateBox(shape.handleId, shape.boundingBoxMm, request.quality ?? 'standard'),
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
      state.lastGoodRebuild.clear();
    },
  };
}
