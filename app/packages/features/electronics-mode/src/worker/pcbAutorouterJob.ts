import type { ComputeWorkerJobContext } from '@3da/compute';
import type { ElectronicsProjectData } from '@3da/core';
import {
  runPcbAutorouter,
  type AutorouterOptions,
  type AutorouterResult,
} from '../model/autorouterEngine';

export const PCB_AUTOROUTER_JOB_KIND = 'electronics.autoroute';

export type PcbAutorouterJobInput = {
  readonly data: ElectronicsProjectData;
  readonly options: AutorouterOptions;
};

/** Executes the grid A* autorouter inside a `@3da/compute` worker lane. */
export function runPcbAutorouterJob(
  input: PcbAutorouterJobInput,
  ctx: ComputeWorkerJobContext,
): AutorouterResult {
  return runPcbAutorouter(input.data, input.options, {
    onProgress: (done, total) => {
      ctx.onProgress(done, Math.max(1, total), `Routing net ${String(done)}/${String(total)}`);
    },
    isCancelled: () => ctx.isCancelled(),
  });
}
