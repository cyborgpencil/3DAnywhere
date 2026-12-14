import type { CamPostFlavor } from '@3da/core';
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
  generatePencilFinishing,
  generateScallopFinishing,
  generateSteepShallowFinishing,
  generateTrueWaterlineFinishing,
} from './cam3dFinishingV3';
import { generateFlowlineFinishing } from './camFlowline';
import { deriveStockTopGuides } from './camFlowlineGeometry';
import {
  generateRotaryIndexedToolpath,
  generateRotaryWrapToolpath,
  type CamRotaryToolpathInput,
  type CamRotaryToolpathResult,
} from './cam4Axis';
import {
  simulateCylinderStockRemoval,
  type CylinderSimulationInput,
  type CylinderSimulationResult,
} from './camCylinderSim';
import {
  generateLaserVectorToolpath,
  type LaserImageInput,
  type LaserToolpathOutput,
  type LaserVectorInput,
} from './camLaserEngine';
import { generateLaserImageToolpath } from './camLaserRaster';
import { simulateLaserGcode, type LaserSimulationResult } from './camLaserSim';

import {
  CAM_25D_JOB_KIND,
  CAM_3D_RELIEF_JOB_KIND,
  CAM_4AXIS_JOB_KIND,
  CAM_CONTOUR_JOB_KIND,
  CAM_CYLINDER_SIM_JOB_KIND,
  CAM_DRILLING_JOB_KIND,
  CAM_FINISHING_JOB_KIND,
  CAM_LASER_GEN_JOB_KIND,
  CAM_LASER_SIM_JOB_KIND,
  CAM_ROUGHING_JOB_KIND,
  CAM_SIMULATE_GPU_JOB_KIND,
  CAM_SIMULATE_JOB_KIND,
} from './camJobKinds';

export {
  CAM_25D_JOB_KIND,
  CAM_3D_RELIEF_JOB_KIND,
  CAM_4AXIS_JOB_KIND,
  CAM_CONTOUR_JOB_KIND,
  CAM_CYLINDER_SIM_JOB_KIND,
  CAM_DRILLING_JOB_KIND,
  CAM_FINISHING_JOB_KIND,
  CAM_LASER_GEN_JOB_KIND,
  CAM_LASER_SIM_JOB_KIND,
  CAM_ROUGHING_JOB_KIND,
  CAM_SIMULATE_GPU_JOB_KIND,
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

/** Runs 3D Parallel, true Waterline, Scallop, Pencil, or Steep/Shallow Finishing inside `@3da/compute`. */
export function runCamFinishingComputeJob(
  input: FinishingToolpathInput,
  ctx: ComputeWorkerJobContext,
): Promise<CamToolpathResult> {
  const hooks = makeHooks(ctx);
  let result: CamToolpathResult;
  if (input.kind === 'scallop-finishing') {
    result = generateScallopFinishing({ ...input, kind: input.kind }, hooks);
  } else if (input.kind === 'pencil-finishing') {
    result = generatePencilFinishing({ ...input, kind: input.kind }, hooks);
  } else if (input.kind === 'steep-shallow-finishing') {
    result = generateSteepShallowFinishing({ ...input, kind: input.kind }, hooks);
  } else if (input.kind === 'flowline-finishing') {
    const fallbackGuides = deriveStockTopGuides(input.stock);
    result = generateFlowlineFinishing(
      {
        meshes: input.meshes,
        meshesWithFaces: input.meshesWithFaces,
        stock: input.stock,
        tool: input.tool,
        stepoverMm: input.stepoverMm,
        stockToLeaveMm: input.stockToLeaveMm,
        safeZMm: input.safeZMm,
        guideA: input.flowlineGuideA?.length ? input.flowlineGuideA : fallbackGuides[0],
        guideB: input.flowlineGuideB?.length ? input.flowlineGuideB : fallbackGuides[1],
        faceIds: input.flowlineFaceIds,
        direction: input.flowlineDirection ?? 'along',
        climb: input.climb ?? true,
      },
      hooks,
    );
  } else if (input.kind === 'waterline-finishing') {
    const trueLoops = generateTrueWaterlineFinishing({ ...input, kind: input.kind }, hooks);
    result = trueLoops.segments.length > 0 ? trueLoops : generateWaterlineFinishing(input, hooks);
  } else {
    result = generateParallelFinishing(input, hooks);
  }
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

/** Runs 4-Axis Indexed 3+1 or Continuous Wrap G93 toolpath generation inside `@3da/compute`. */
export function runCam4AxisComputeJob(
  input: CamRotaryToolpathInput,
  ctx: ComputeWorkerJobContext,
): Promise<CamRotaryToolpathResult> {
  const hooks = makeHooks(ctx);
  const result =
    input.mode === 'wrap-g93'
      ? generateRotaryWrapToolpath(input, hooks)
      : generateRotaryIndexedToolpath(input, hooks);
  return ctx.isCancelled() ? Promise.reject(new Error('Cancelled')) : Promise.resolve(result);
}

/** Runs cylindrical radial heightmap simulation inside `@3da/compute`. */
export function runCamCylinderSimComputeJob(
  input: CylinderSimulationInput,
  ctx: ComputeWorkerJobContext,
): Promise<CylinderSimulationResult> {
  const result = simulateCylinderStockRemoval(input);
  return ctx.isCancelled() ? Promise.reject(new Error('Cancelled')) : Promise.resolve(result);
}

export type LaserGenerateJobInput =
  | { readonly kind: 'vector'; readonly vector: LaserVectorInput }
  | { readonly kind: 'image'; readonly image: LaserImageInput };

/** Runs diode laser vector or image raster generation inside `@3da/compute`. */
export function runCamLaserGenComputeJob(
  input: LaserGenerateJobInput,
  ctx: ComputeWorkerJobContext,
): Promise<LaserToolpathOutput> {
  const hooks = makeHooks(ctx);
  const result =
    input.kind === 'image'
      ? generateLaserImageToolpath(input.image, hooks)
      : generateLaserVectorToolpath(input.vector, hooks);
  return ctx.isCancelled() ? Promise.reject(new Error('Cancelled')) : Promise.resolve(result);
}

/** Simulates laser burn intensity and job time from exported G-code inside `@3da/compute`. */
export function runCamLaserSimComputeJob(
  input: {
    readonly machine: CamPostFlavor;
    readonly gcodeText: string;
    readonly progress01?: number | undefined;
  },
  ctx: ComputeWorkerJobContext,
): Promise<LaserSimulationResult> {
  const result = simulateLaserGcode(input);
  return ctx.isCancelled() ? Promise.reject(new Error('Cancelled')) : Promise.resolve(result);
}
