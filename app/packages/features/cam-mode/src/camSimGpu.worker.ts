import {
  bindComputeWorkerHost,
  type ComputeWorkerHostScope,
  type ComputeWorkerJobContext,
} from '@3da/compute';
import { createWebGL2HeightfieldSession } from './camGpuHeightfieldSim';
import { CAM_SIMULATE_GPU_JOB_KIND } from './camJobKinds';
import {
  simulateStockRemoval,
  type StockSimulationInput,
  type StockSimulationResult,
} from './stockSim';

const session = createWebGL2HeightfieldSession();

/** Runs WebGL2 OffscreenCanvas heightfield simulation in worker, falling back cleanly if unavailable. */
export function runCamSimulateGpuComputeJob(
  input: StockSimulationInput,
  ctx: ComputeWorkerJobContext,
): Promise<StockSimulationResult> {
  const gpuResult = session.simulate(input);
  const result: StockSimulationResult = gpuResult ?? {
    ...simulateStockRemoval(input),
    simBackend: 'main-thread-fallback',
  };
  return ctx.isCancelled() ? Promise.reject(new Error('Cancelled')) : Promise.resolve(result);
}

const workerSelf = self as unknown as ComputeWorkerHostScope;

bindComputeWorkerHost(workerSelf, {
  [CAM_SIMULATE_GPU_JOB_KIND]: runCamSimulateGpuComputeJob,
});
