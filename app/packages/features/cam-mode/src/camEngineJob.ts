import type { ComputeWorkerJobContext } from '@3da/compute';
import {
  generateParallelFinishing,
  generateWaterlineFinishing,
  type CamToolpathResult,
  type FinishingToolpathInput,
} from './dropCutter';

export const CAM_FINISHING_JOB_KIND = 'cam:finishing';

/** Runs 3D Parallel or Waterline Finishing inside the `@3da/compute` worker host. */
export function runCamFinishingComputeJob(
  input: FinishingToolpathInput,
  ctx: ComputeWorkerJobContext,
): Promise<CamToolpathResult> {
  const hooks = {
    isCancelled: ctx.isCancelled,
    onProgress: (done: number, total: number) => {
      ctx.onProgress(done, total);
    },
  };
  const result =
    input.kind === 'waterline-finishing'
      ? generateWaterlineFinishing(input, hooks)
      : generateParallelFinishing(input, hooks);
  if (ctx.isCancelled()) {
    return Promise.reject(new Error('Cancelled'));
  }
  return Promise.resolve(result);
}
