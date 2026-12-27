import {
  ComputeJobCancelledError,
  type ComputeWorkerJobContext,
  type JobHandle,
  type JobManager,
  type JobProgress,
} from '@3da/compute';
import { runScanCleanupWorkerOp } from './scanCleanupWorkerOps';
import { runScanMeshOpsWorkerOp } from './scanMeshOpsWorkerOps';
import { runScanSurfaceWorkerOp } from './scanSurfaceWorkerOps';
import { isotropicRemesh, voxelDecimatePoints } from './scanDecimate';
import { measureMeshDeviationMm, simplifyScanMesh } from './scanMeshopt';
import { cropPointCloud, removeOutliers } from './scanOps';
import { buildPointCloudData, parseAndAutoSimplifyScan, scalePointCloudData } from './scanParsers';
import { reconstructSurface } from './scanReconstruct';
import type { ScanComputeEngine, ScanWorkerJobInput, ScanWorkerJobOutput } from './scanTypes';

export const SCAN_COMPUTE_JOB_KIND = 'scan-mode.compute';

async function runMeshOrReconOp(
  input: Extract<ScanWorkerJobInput, { op: 'decimate' | 'remesh' | 'reconstruct' }>,
  onProgress: (done: number, message: string) => void,
  checkCancelled: () => void,
): Promise<ScanWorkerJobOutput> {
  if (input.op === 'decimate') {
    onProgress(40, input.previewOnly ? 'Previewing decimation' : 'Decimating scan');
    checkCancelled();
    if (input.mesh) {
      const simplified = await simplifyScanMesh(
        input.mesh,
        input.targetCount,
        0.05,
        input.toleranceMm,
      );
      const refMesh = input.originalMesh ?? input.mesh;
      const deviation = measureMeshDeviationMm(refMesh, simplified.mesh, input.toleranceMm ?? 0.1);
      return {
        op: 'decimate',
        cloud: buildPointCloudData(
          simplified.mesh.positions,
          simplified.mesh.normals,
          undefined,
          simplified.mesh,
        ),
        previewOnly: input.previewOnly,
        deviation,
      };
    }
    return {
      op: 'decimate',
      cloud: voxelDecimatePoints(input.positions, input.normals, input.colors, input.targetCount),
      previewOnly: input.previewOnly,
    };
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
  run: async (input, hooks) => {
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
          result: await parseAndAutoSimplifyScan(
            input.fileName,
            input.bytes,
            input.units,
            input.scaleFactor ?? 1,
            {
              workingMaxPoints: input.workingMaxPoints,
              workingMaxTriangles: input.workingMaxTriangles,
            },
          ),
        };
      case 'rescale': {
        onProgress(45, 'Rescaling scan');
        checkCancelled();
        const baseCloud = buildPointCloudData(
          input.positions,
          input.normals,
          input.colors,
          input.mesh,
        );
        return { op: 'rescale', cloud: scalePointCloudData(baseCloud, input.factor) };
      }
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
      case 'deleteSelection':
      case 'clipPlane':
      case 'removeFragments':
      case 'analyzeRepair':
      case 'fillHoles':
      case 'fixNormals':
      case 'smooth':
        return runScanCleanupWorkerOp(input, onProgress, checkCancelled);
      case 'fitSurface':
      case 'trimSurface':
      case 'thickenSurface':
        return runScanSurfaceWorkerOp(input, onProgress, checkCancelled);
      case 'defeature':
      case 'smoothBoundary':
      case 'mergeScans':
      case 'segmentMesh':
        return runScanMeshOpsWorkerOp(input, onProgress, checkCancelled);
    }
  },
};

/** Worker handler bound into `scanEngine.worker.ts` on `@3da/compute`. */
export async function runScanComputeJob(
  input: ScanWorkerJobInput,
  context: ComputeWorkerJobContext,
): Promise<ScanWorkerJobOutput> {
  return await scanComputeEngine.run(input, {
    checkCancelled: () => {
      if (context.isCancelled()) {
        throw new ComputeJobCancelledError('cancelled');
      }
    },
    onProgress: (done, total, message) => {
      context.onProgress(done, total, message);
    },
  });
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
