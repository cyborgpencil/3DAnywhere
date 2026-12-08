import type { ComputeWorkerLike } from '@3da/compute';

export * from '../../../features/cam-mode/src/index';

/** Creates a dedicated CAM compute worker backed by `@3da/compute`. */
export function createCamComputeWorker(): ComputeWorkerLike {
  return new Worker(
    new URL('../../../features/cam-mode/src/camEngine.worker.ts', import.meta.url),
    { type: 'module' },
  ) as unknown as ComputeWorkerLike;
}
