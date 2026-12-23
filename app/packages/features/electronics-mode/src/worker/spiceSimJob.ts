import type { ComputeWorkerJobContext } from '@3da/compute';
import type { ElectronicsProjectData, ElectronicsSimulationConfig } from '@3da/core';
import { buildSpiceCircuitFromProject } from '../model/spiceNetlistBuilder';
import { runSpiceSimulation, type SpiceSimulationResult } from '../model/spiceSolverEngine';

export const SPICE_SIM_JOB_KIND = 'electronics.spiceSim';

export type SpiceSimJobInput = {
  readonly data: ElectronicsProjectData;
  readonly config: ElectronicsSimulationConfig;
};

/** Executes offline SPICE MNA simulation inside a dedicated `@3da/compute` worker lane. */
export function runSpiceSimJob(
  input: SpiceSimJobInput,
  ctx: ComputeWorkerJobContext,
): SpiceSimulationResult {
  const circuit = buildSpiceCircuitFromProject(input.data, input.config);
  return runSpiceSimulation(circuit, input.config, {
    onProgress: (done, total) => {
      ctx.onProgress(done, Math.max(1, total), `Simulating ${String(done)}/${String(total)}`);
    },
    isCancelled: () => ctx.isCancelled(),
  });
}
