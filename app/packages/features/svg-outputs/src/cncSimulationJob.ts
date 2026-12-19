import type { ComputeWorkerJobContext } from '@3da/compute';
import type { CncToolSpec } from '@3da/core';
import { analyzeCncGcodeAsync, type CncSimulationAnalysis } from './cncSimulation';
import type { CncStockBounds } from './types';

export const CNC_SIM_JOB_KIND = 'svg-outputs:cnc-sim';

export type CncSimComputeInput = {
  readonly gcode: string;
  readonly stock: CncStockBounds;
  readonly depthSlackMm: number;
  readonly toolSpecs?: readonly CncToolSpec[] | undefined;
};

/** Compute-worker handler for 2.5D CNC simulation via @3da/compute. */
export async function runCncSimComputeJob(
  input: CncSimComputeInput,
  context: ComputeWorkerJobContext,
  options?: CncSimJobRunnerOptions,
): Promise<CncSimulationAnalysis> {
  const analysis = await analyzeCncGcodeAsync(input.gcode, input.stock, {
    depthSlackMm: input.depthSlackMm,
    toolSpecs: input.toolSpecs,
    chunkSize: options?.chunkSize,
    cellSizeOverrideMm: options?.cellSizeOverrideMm,
    isCancelled: context.isCancelled,
    onProgress: (done, total) => {
      context.onProgress(done, total);
    },
  });
  if (analysis === null) {
    throw new Error('Cancelled');
  }
  return analysis;
}

export type CncSimWorkerRequest =
  | {
      readonly kind: 'analyze';
      readonly id: number;
      readonly gcode: string;
      readonly stock: CncStockBounds;
      readonly depthSlackMm: number;
      readonly toolSpecs?: readonly CncToolSpec[] | undefined;
    }
  | {
      readonly kind: 'cancel';
      readonly id: number;
    };

export type CncSimWorkerResponse =
  | {
      readonly kind: 'progress';
      readonly id: number;
      readonly done: number;
      readonly total: number;
    }
  | {
      readonly kind: 'result';
      readonly id: number;
      readonly analysis: CncSimulationAnalysis;
    }
  | {
      readonly kind: 'error';
      readonly id: number;
      readonly message: string;
    };

export type CncSimJobRunnerOptions = {
  readonly chunkSize?: number | undefined;
  readonly cellSizeOverrideMm?: number | undefined;
};

export type CncSimJobRunner = {
  readonly handleMessage: (request: CncSimWorkerRequest) => Promise<void>;
};

/** Pure cooperative job runner for 2.5D CNC simulation worker messages. */
export function createCncSimJobRunner(
  post: (message: CncSimWorkerResponse) => void,
  options?: CncSimJobRunnerOptions,
): CncSimJobRunner {
  const cancelled = new Set<number>();
  let activeId: number | null = null;

  const runAnalyze = async (
    request: Extract<CncSimWorkerRequest, { readonly kind: 'analyze' }>,
  ): Promise<void> => {
    const { id } = request;
    if (activeId !== null && activeId !== id) {
      cancelled.add(activeId);
    }
    activeId = id;
    cancelled.delete(id);

    try {
      const analysis = await analyzeCncGcodeAsync(request.gcode, request.stock, {
        depthSlackMm: request.depthSlackMm,
        toolSpecs: request.toolSpecs,
        chunkSize: options?.chunkSize,
        cellSizeOverrideMm: options?.cellSizeOverrideMm,
        isCancelled: () => cancelled.has(id),
        onProgress: (done, total) => {
          if (!cancelled.has(id)) {
            post({ kind: 'progress', id, done, total });
          }
        },
      });
      if (analysis !== null && !cancelled.has(id)) {
        post({ kind: 'result', id, analysis });
      }
    } catch (error: unknown) {
      if (!cancelled.has(id)) {
        post({
          kind: 'error',
          id,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    } finally {
      cancelled.delete(id);
      if (activeId === id) {
        activeId = null;
      }
    }
  };

  return {
    handleMessage: (request) => {
      if (request.kind === 'cancel') {
        cancelled.add(request.id);
        if (activeId === request.id) {
          activeId = null;
        }
        return Promise.resolve();
      }
      return runAnalyze(request);
    },
  };
}
