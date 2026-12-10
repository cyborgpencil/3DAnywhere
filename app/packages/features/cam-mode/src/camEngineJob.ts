import type { ComputeWorkerJobContext } from '@3da/compute';
import {
  generateParallelFinishing,
  generateWaterlineFinishing,
  type CamToolpathResult,
  type FinishingToolpathInput,
} from './dropCutter';
import { generateContour3d, generatePocketRoughing, type RoughingToolpathInput } from './roughing';
import {
  generateDrillingToolpath,
  type DrillingToolpathInput,
  type DrillingToolpathResult,
} from './drilling';
import {
  simulateStockRemoval,
  type StockSimulationInput,
  type StockSimulationResult,
} from './stockSim';
import type { Cam25dInput } from './cam25dOps';
import { generateCam25dToolpath } from './cam25dPocketVcarve';
import {
  generate3dReliefToolpath,
  generateZLevelRoughingWithIslands,
  type Cam3dReliefInput,
} from './cam3dRelief';

import {
  CAM_25D_JOB_KIND,
  CAM_3D_RELIEF_JOB_KIND,
  CAM_CONTOUR_JOB_KIND,
  CAM_DRILLING_JOB_KIND,
  CAM_FINISHING_JOB_KIND,
  CAM_ROUGHING_JOB_KIND,
  CAM_SIMULATE_JOB_KIND,
} from './camJobKinds';

export {
  CAM_25D_JOB_KIND,
  CAM_3D_RELIEF_JOB_KIND,
  CAM_CONTOUR_JOB_KIND,
  CAM_DRILLING_JOB_KIND,
  CAM_FINISHING_JOB_KIND,
  CAM_ROUGHING_JOB_KIND,
  CAM_SIMULATE_JOB_KIND,
};

function makeHooks(ctx: ComputeWorkerJobContext) {
  return {
    isCancelled: ctx.isCancelled,
    onProgress: (done: number, total: number) => {
      ctx.onProgress(done, total);
    },
  };
}

/** Runs 3D Parallel or Waterline Finishing inside the `@3da/compute` worker host. */
export function runCamFinishingComputeJob(
  input: FinishingToolpathInput,
  ctx: ComputeWorkerJobContext,
): Promise<CamToolpathResult> {
  const result =
    input.kind === 'waterline-finishing'
      ? generateWaterlineFinishing(input, makeHooks(ctx))
      : generateParallelFinishing(input, makeHooks(ctx));
  return ctx.isCancelled() ? Promise.reject(new Error('Cancelled')) : Promise.resolve(result);
}

/** Runs 3D Z-level Pocket Roughing inside `@3da/compute`. */
export function runCamRoughingComputeJob(
  input: RoughingToolpathInput,
  ctx: ComputeWorkerJobContext,
): Promise<CamToolpathResult> {
  const result = generatePocketRoughing(input, makeHooks(ctx));
  return ctx.isCancelled() ? Promise.reject(new Error('Cancelled')) : Promise.resolve(result);
}

/** Runs 3D Contouring inside `@3da/compute`. */
export function runCamContourComputeJob(
  input: RoughingToolpathInput,
  ctx: ComputeWorkerJobContext,
): Promise<CamToolpathResult> {
  const result = generateContour3d(input, makeHooks(ctx));
  return ctx.isCancelled() ? Promise.reject(new Error('Cancelled')) : Promise.resolve(result);
}

/** Runs 3D Drilling toolpath generation inside `@3da/compute`. */
export function runCamDrillingComputeJob(
  input: DrillingToolpathInput,
  ctx: ComputeWorkerJobContext,
): Promise<DrillingToolpathResult> {
  const result = generateDrillingToolpath(input);
  return ctx.isCancelled() ? Promise.reject(new Error('Cancelled')) : Promise.resolve(result);
}

/** Runs 3D heightfield stock material removal & collision check inside `@3da/compute`. */
export function runCamSimulateComputeJob(
  input: StockSimulationInput,
  ctx: ComputeWorkerJobContext,
): Promise<StockSimulationResult> {
  const result = simulateStockRemoval(input);
  return ctx.isCancelled() ? Promise.reject(new Error('Cancelled')) : Promise.resolve(result);
}

/** Runs 2.5D operations (Facing, Contour, Pocket, Engrave, V-Carve, Adaptive, Rest, Chamfer) inside `@3da/compute`. */
export function runCam25dComputeJob(
  input: Cam25dInput,
  ctx: ComputeWorkerJobContext,
): Promise<CamToolpathResult> {
  const result = generateCam25dToolpath(input, makeHooks(ctx));
  return ctx.isCancelled() ? Promise.reject(new Error('Cancelled')) : Promise.resolve(result);
}

/** Runs 3D Relief or Z-level Roughing with islands inside `@3da/compute`. */
export function runCam3dReliefComputeJob(
  input: Cam3dReliefInput,
  ctx: ComputeWorkerJobContext,
): Promise<CamToolpathResult> {
  const result =
    input.kind === 'z-level-roughing'
      ? generateZLevelRoughingWithIslands(input, makeHooks(ctx))
      : generate3dReliefToolpath(input, makeHooks(ctx));
  return ctx.isCancelled() ? Promise.reject(new Error('Cancelled')) : Promise.resolve(result);
}
