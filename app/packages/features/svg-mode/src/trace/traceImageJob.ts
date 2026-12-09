import {
  ComputeJobCancelledError,
  type ComputeWorkerJobContext,
  type JobHandle,
  type JobManager,
  type JobProgress,
} from '@3da/compute';
import { runTraceImage } from './traceEngine';
import type { TraceResult, TraceWorkerInput } from './traceTypes';

export const TRACE_IMAGE_JOB_KIND = 'svg-mode.trace-image';

/** Compute-worker handler for Image Trace via @3da/compute. */
export async function runTraceImageComputeJob(
  input: TraceWorkerInput,
  context: ComputeWorkerJobContext,
): Promise<TraceResult> {
  return Promise.resolve(
    runTraceImage(input, {
      checkCancelled: () => {
        if (context.isCancelled()) {
          throw new ComputeJobCancelledError('cancelled');
        }
      },
      onProgress: (pct) => {
        context.onProgress(pct, 100, 'Tracing image');
      },
    }),
  );
}

export type TraceImageJobRunner = {
  readonly run: (
    input: TraceWorkerInput,
    onProgress?: (progress: JobProgress) => void,
  ) => JobHandle<TraceResult>;
};

function hashTraceInput(input: TraceWorkerInput): string {
  const b = input.boundaryMm.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(';');
  const ex = input.excludePolysMm
    .map((poly) => poly.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(';'))
    .join('|');
  const p = input.params;
  return [
    input.placement.imageId,
    `${String(input.width)}x${String(input.height)}`,
    `${input.placement.widthMm.toFixed(3)}x${input.placement.heightMm.toFixed(3)}`,
    b,
    ex,
    p.mode,
    p.thresholdPct,
    p.blurPx,
    p.ignoreSpecksPx,
    p.smoothingPct,
    p.cornerAngleDeg,
    p.simplifyMm,
    p.fitTo,
    p.invert ? 1 : 0,
    p.autoStraighten ? 1 : 0,
    p.skipText ? 1 : 0,
  ].join('#');
}

/** Creates a JobManager-backed Trace runner with lane priority & LRU result cache. */
export function createTraceImageJobRunner(compute: JobManager): TraceImageJobRunner {
  return {
    run: (input, onProgress) =>
      compute.submit<TraceWorkerInput, TraceResult>({
        kind: TRACE_IMAGE_JOB_KIND,
        key: `trace:${input.placement.imageId}`,
        lane: 'preview',
        input,
        inputHash: hashTraceInput(input),
        onProgress,
      }),
  };
}
