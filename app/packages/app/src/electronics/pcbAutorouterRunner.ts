import {
  createJobManager,
  isComputeJobCancelledError,
  type ComputeWorkerLike,
  type JobHandle,
  type JobManager,
} from '@3da/compute';
import type { ElectronicsProjectData } from '@3da/core';
import {
  runPcbAutorouter,
  type AutorouterOptions,
  type AutorouterResult,
} from '../../../features/electronics-mode/src/model/autorouterEngine';
import { PCB_AUTOROUTER_JOB_KIND } from '../../../features/electronics-mode/src/worker/pcbAutorouterJob';

let jobManager: JobManager | null = null;
let activeHandle: JobHandle<AutorouterResult> | null = null;

function getAutorouterJobManager(): JobManager {
  if (jobManager) return jobManager;
  const jm = createJobManager({ cacheMaxEntries: 8 });
  jm.registerWorker(
    PCB_AUTOROUTER_JOB_KIND,
    () =>
      new Worker(
        new URL(
          '../../../features/electronics-mode/src/worker/pcbAutorouter.worker.ts',
          import.meta.url,
        ),
        { type: 'module' },
      ) as unknown as ComputeWorkerLike,
  );
  jobManager = jm;
  return jm;
}

/** Cancels any running lazy-worker autorouter job. */
export function cancelActivePcbAutorouter(): void {
  activeHandle?.cancel();
  activeHandle = null;
}

/** Runs the PCB autorouter in a dedicated lazy worker (with synchronous fallback when `Worker` is unavailable). */
export async function runPcbAutorouterInWorker(
  data: ElectronicsProjectData,
  options: AutorouterOptions,
  onProgress?: (pct: number, message: string) => void,
): Promise<AutorouterResult | null> {
  cancelActivePcbAutorouter();
  if (typeof Worker === 'undefined') {
    onProgress?.(100, 'Routing complete');
    return runPcbAutorouter(data, options);
  }
  const jm = getAutorouterJobManager();
  const handle = jm.submit<
    { readonly data: ElectronicsProjectData; readonly options: AutorouterOptions },
    AutorouterResult
  >({
    kind: PCB_AUTOROUTER_JOB_KIND,
    key: 'electronics-autoroute',
    lane: 'job',
    input: { data, options },
    onProgress: (p) => {
      const pct = Math.round((p.done / Math.max(1, p.total)) * 100);
      onProgress?.(pct, p.message ?? 'Routing...');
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
