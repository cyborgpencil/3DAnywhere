import {
  createJobManager,
  isComputeJobCancelledError,
  type ComputeWorkerLike,
  type JobHandle,
  type JobManager,
} from '@3da/compute';
import type { ElectronicsProjectData, ElectronicsSimulationConfig } from '@3da/core';
import { buildSpiceCircuitFromProject } from '../../../features/electronics-mode/src/model/spiceNetlistBuilder';
import {
  runSpiceSimulation,
  type SpiceSimulationResult,
} from '../../../features/electronics-mode/src/model/spiceSolverEngine';
import { SPICE_SIM_JOB_KIND } from '../../../features/electronics-mode/src/worker/spiceSimJob';

let jobManager: JobManager | null = null;
let activeHandle: JobHandle<SpiceSimulationResult> | null = null;

function getSpiceJobManager(): JobManager {
  if (jobManager) return jobManager;
  const jm = createJobManager({ cacheMaxEntries: 12 });
  jm.registerWorker(
    SPICE_SIM_JOB_KIND,
    () =>
      new Worker(
        new URL(
          '../../../features/electronics-mode/src/worker/spiceSim.worker.ts',
          import.meta.url,
        ),
        { type: 'module' },
      ) as unknown as ComputeWorkerLike,
  );
  jobManager = jm;
  return jm;
}

/** Cancels any active SPICE simulation worker job. */
export function cancelActiveSpiceSim(): void {
  activeHandle?.cancel();
  activeHandle = null;
}

/** Runs offline SPICE simulation in a lazy worker (with synchronous fallback when `Worker` is absent). */
export async function runSpiceSimInWorker(
  data: ElectronicsProjectData,
  config: ElectronicsSimulationConfig,
  onProgress?: (pct: number, message: string) => void,
): Promise<SpiceSimulationResult | null> {
  cancelActiveSpiceSim();
  if (typeof Worker === 'undefined') {
    const circuit = buildSpiceCircuitFromProject(data, config);
    onProgress?.(100, 'Simulation complete');
    return runSpiceSimulation(circuit, config);
  }
  const jm = getSpiceJobManager();
  const handle = jm.submit<
    { readonly data: ElectronicsProjectData; readonly config: ElectronicsSimulationConfig },
    SpiceSimulationResult
  >({
    kind: SPICE_SIM_JOB_KIND,
    key: `spice-${config.analysis}-${config.presetId ?? 'sch'}-${String(Date.now())}`,
    lane: 'job',
    input: { data, config },
    onProgress: (p) => {
      const pct = Math.round((p.done / Math.max(1, p.total)) * 100);
      onProgress?.(pct, p.message ?? 'Simulating...');
    },
  });
  activeHandle = handle;
  try {
    return await handle.promise;
  } catch (err) {
    if (isComputeJobCancelledError(err)) return null;
    throw err;
  } finally {
    if (activeHandle === handle) activeHandle = null;
  }
}
