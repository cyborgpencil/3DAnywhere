import {
  ComputeJobCancelledError,
  type ComputeWorkerJobContext,
  type JobHandle,
  type JobManager,
  type JobProgress,
} from '@3da/compute';
import { decimateMesh, isotropicRemesh, voxelDecimatePoints } from './scanDecimate';
import { cropPointCloud, removeOutliers } from './scanOps';
import { buildPointCloudData, parseScanBytes } from './scanParsers';
import { reconstructSurface } from './scanReconstruct';
import type { ScanComputeEngine, ScanWorkerJobInput, ScanWorkerJobOutput } from './scanTypes';

export const SCAN_COMPUTE_JOB_KIND = 'scan-mode.compute';

function runMeshOrReconOp(
  input: Extract<ScanWorkerJobInput, { op: 'decimate' | 'remesh' | 'reconstruct' }>,
  onProgress: (done: number, message: string) => void,
  checkCancelled: () => void,
): ScanWorkerJobOutput {
  if (input.op === 'decimate') {
    onProgress(40, 'Decimating scan');
    checkCancelled();
    const cloud = input.mesh
      ? buildPointCloudData(
          input.positions,
          input.normals,
          input.colors,
          decimateMesh(input.mesh, input.targetCount),
        )
      : voxelDecimatePoints(input.positions, input.normals, input.colors, input.targetCount);
    return { op: 'decimate', cloud };
  }
  if (input.op === 'remesh') {
    onProgress(45, 'Isotropic remeshing');
    checkCancelled();
    const nextMesh = isotropicRemesh(input.mesh, input.targetEdgeMm, input.iterations);
    return {
      op: 'remesh',
      cloud: buildPointCloudData(input.positions, input.normals, input.colors, nextMesh),
    };
  }
  return {
    op: 'reconstruct',
    cloud: reconstructSurface(
      input.positions,
      input.normals,
      input.colors,
      input.boundsMm,
      input.options,
      (pct) => {
        onProgress(pct, 'Reconstructing surface');
      },
      checkCancelled,
    ),
  };
}

export const scanComputeEngine: ScanComputeEngine = {
  run: (input, hooks) => {
    const checkCancelled = () => {
      hooks?.checkCancelled?.();
    };
    const onProgress = (done: number, message: string) => {
      hooks?.onProgress?.(done, 100, message);
    };
    switch (input.op) {
      case 'parse':
        onProgress(20, 'Parsing scan file');
        checkCancelled();
        return {
          op: 'parse',
          result: parseScanBytes(input.fileName, input.bytes, input.units),
        };
      case 'crop':
        onProgress(50, 'Cropping point cloud');
        checkCancelled();
        return {
          op: 'crop',
          result: cropPointCloud(input.positions, input.normals, input.colors, input.cropBoxMm),
        };
      case 'clean':
        onProgress(50, 'Removing statistical outliers');
        checkCancelled();
        return {
          op: 'clean',
          result: removeOutliers(
            input.positions,
            input.normals,
            input.colors,
            input.boundsMm,
            input.sigma,
          ),
        };
      case 'decimate':
      case 'remesh':
      case 'reconstruct':
        return runMeshOrReconOp(input, onProgress, checkCancelled);
    }
  },
};

/** Worker handler bound into `scanEngine.worker.ts` on `@3da/compute`. */
export async function runScanComputeJob(
  input: ScanWorkerJobInput,
  context: ComputeWorkerJobContext,
): Promise<ScanWorkerJobOutput> {
  return Promise.resolve(
    scanComputeEngine.run(input, {
      checkCancelled: () => {
        if (context.isCancelled()) {
          throw new ComputeJobCancelledError('cancelled');
        }
      },
      onProgress: (done, total, message) => {
        context.onProgress(done, total, message);
      },
    }),
  );
}

export type ScanJobRunner = {
  readonly run: (
    key: string,
    input: ScanWorkerJobInput,
    onProgress?: (progress: JobProgress) => void,
  ) => JobHandle<ScanWorkerJobOutput>;
};

/** Creates a JobManager-backed Scan runner on the `'job'` lane. */
export function createScanJobRunner(compute: JobManager): ScanJobRunner {
  return {
    run: (key, input, onProgress) =>
      compute.submit<ScanWorkerJobInput, ScanWorkerJobOutput>({
        kind: SCAN_COMPUTE_JOB_KIND,
        key,
        lane: 'job',
        input,
        onProgress,
      }),
  };
}
