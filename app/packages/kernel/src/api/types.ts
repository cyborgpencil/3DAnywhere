import type { NodeId } from '@3da/core';
import type {
  BooleanOpKind,
  BooleanRequest,
  BooleanResult,
  ExportMeshRequest,
  ExportMeshResult,
  ExportStepRequest,
  ExportStepResult,
  ExtrudeRequest,
  ExtrudeResult,
  ImportIgesRequest,
  ImportIgesResult,
  ImportStepRequest,
  ImportStepResult,
  KernelErrorCode,
  KernelErrorPayload,
  KernelProgressEvent,
  KernelRequestId,
  KernelRequestLane,
  MeasureElementRequest,
  MeasureElementResult,
  RebuildRequest,
  RebuildResult,
  TessellateBatchRequest,
  TessellateBatchResult,
  TessellateRequest,
  TessellateResult,
} from '../protocol/types';

export const DEFAULT_VOLUME_TOLERANCE_MM3 = 1e-6;

export class KernelError extends Error {
  readonly code: KernelErrorCode;
  readonly featureId: NodeId | undefined;

  constructor(code: KernelErrorCode, message: string, featureId?: NodeId) {
    super(message);
    this.name = 'KernelError';
    this.code = code;
    this.featureId = featureId;
  }

  toPayload(): KernelErrorPayload {
    return this.featureId !== undefined
      ? { code: this.code, message: this.message, featureId: this.featureId }
      : { code: this.code, message: this.message };
  }
}

export function isKernelError(value: unknown): value is KernelError {
  return value instanceof KernelError;
}

export type KernelCallOptions = {
  readonly lane?: KernelRequestLane | undefined;
  readonly requestId?: KernelRequestId | undefined;
  readonly signal?: AbortSignal | undefined;
  readonly onProgress?: ((event: KernelProgressEvent) => void) | undefined;
  /** Skips between-job heap threshold recycling for post-restart document replay requests. */
  readonly skipHeapRecycle?: boolean | undefined;
};

export type KernelRestartReason = 'crash' | 'timeout' | 'heap-recycle';

export type KernelRestartEvent = {
  readonly id: number;
  readonly reason: KernelRestartReason;
  readonly generation: number;
  readonly previousWasmHeapBytes: number | null;
  readonly detail?: string | undefined;
  readonly timestamp: number;
};

export type KernelSupervisorSnapshot = {
  readonly enabled: boolean;
  readonly generation: number;
  readonly restartCount: number;
  readonly recycleCount: number;
  readonly lastRestart: KernelRestartEvent | null;
  readonly wasmHeapBytes: number | null;
  readonly peakWasmHeapBytes: number | null;
  readonly heapRecycleThresholdBytes: number;
  readonly recyclePending: boolean;
};

export type VolumeCheckContext = {
  readonly op: 'extrude' | 'revolve' | 'boolean';
  readonly booleanOp?: BooleanOpKind | undefined;
  readonly featureId: NodeId | null;
  readonly volumeBeforeMm3: number;
  readonly volumeAfterMm3: number;
};

export type VolumeCheckResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: string };

export type VolumeSanityCheck = (ctx: VolumeCheckContext) => VolumeCheckResult;

/** Default volume sanity check guarding against degenerate or unchanged-volume boolean results. */
export function defaultVolumeSanityCheck(ctx: VolumeCheckContext): VolumeCheckResult {
  if (!Number.isFinite(ctx.volumeAfterMm3) || ctx.volumeAfterMm3 < 0) {
    return { ok: false, reason: 'Result volume is invalid or negative.' };
  }
  if (ctx.op === 'extrude' || ctx.op === 'revolve') {
    if (ctx.volumeAfterMm3 <= DEFAULT_VOLUME_TOLERANCE_MM3) {
      return {
        ok: false,
        reason:
          ctx.op === 'revolve' ? 'Revolve produced zero volume.' : 'Extrude produced zero volume.',
      };
    }
    return { ok: true };
  }

  if (ctx.booleanOp === 'cut') {
    if (Math.abs(ctx.volumeAfterMm3 - ctx.volumeBeforeMm3) <= DEFAULT_VOLUME_TOLERANCE_MM3) {
      return { ok: false, reason: 'Cut operation left target volume unchanged.' };
    }
    return { ok: true };
  }
  if (ctx.booleanOp === 'union') {
    if (ctx.volumeAfterMm3 < ctx.volumeBeforeMm3 - DEFAULT_VOLUME_TOLERANCE_MM3) {
      return { ok: false, reason: 'Union decreased target volume.' };
    }
    return { ok: true };
  }
  if (ctx.volumeAfterMm3 <= DEFAULT_VOLUME_TOLERANCE_MM3) {
    return { ok: false, reason: 'Intersect produced zero volume.' };
  }
  return { ok: true };
}

export type Kernel = {
  readonly extrude: (
    request: ExtrudeRequest,
    options?: KernelCallOptions,
  ) => Promise<ExtrudeResult>;
  readonly boolean: (
    request: BooleanRequest,
    options?: KernelCallOptions,
  ) => Promise<BooleanResult>;
  readonly rebuild: (
    request: RebuildRequest,
    options?: KernelCallOptions,
  ) => Promise<RebuildResult>;
  readonly tessellate: (
    request: TessellateRequest,
    options?: KernelCallOptions,
  ) => Promise<TessellateResult>;
  readonly tessellateBatch?: (
    request: TessellateBatchRequest,
    options?: KernelCallOptions,
  ) => Promise<TessellateBatchResult>;
  readonly importStep: (
    request: ImportStepRequest,
    options?: KernelCallOptions,
  ) => Promise<ImportStepResult>;
  readonly importIges: (
    request: ImportIgesRequest,
    options?: KernelCallOptions,
  ) => Promise<ImportIgesResult>;
  readonly exportStep: (
    request: ExportStepRequest,
    options?: KernelCallOptions,
  ) => Promise<ExportStepResult>;
  readonly exportMesh: (
    request: ExportMeshRequest,
    options?: KernelCallOptions,
  ) => Promise<ExportMeshResult>;
  readonly measureElement: (
    request: MeasureElementRequest,
    options?: KernelCallOptions,
  ) => Promise<MeasureElementResult>;
  readonly cancel: (requestId: KernelRequestId) => boolean;
  readonly cancelLane: (lane: KernelRequestLane) => number;
  readonly getLastGoodRebuild: () => RebuildResult | null;
  readonly dispose: () => void;
};
