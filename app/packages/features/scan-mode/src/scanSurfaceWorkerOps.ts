import { fitOrganicSurfacePatch } from './scanSurfaceFit';
import { offsetAndThickenSurface } from './scanSurfaceThicken';
import { trimSurfaceByLoop3D, trimSurfaceByPlane } from './scanSurfaceTrim';
import type { ScanWorkerJobInput, ScanWorkerJobOutput } from './scanTypes';

type SurfaceWorkerInput = Extract<
  ScanWorkerJobInput,
  { op: 'fitSurface' | 'trimSurface' | 'thickenSurface' }
>;

/** Runs Scan Mode Phase 3 surface ops inside the `@3da/compute` worker. */
export function runScanSurfaceWorkerOp(
  input: SurfaceWorkerInput,
  onProgress: (done: number, message: string) => void,
  checkCancelled: () => void,
): ScanWorkerJobOutput {
  if (input.op === 'fitSurface') {
    onProgress(35, 'Fitting cubic B-spline surface patch');
    checkCancelled();
    const fitted = fitOrganicSurfacePatch(input.fitInput);
    return { op: 'fitSurface', fitted };
  }
  if (input.op === 'trimSurface') {
    onProgress(40, 'Trimming surface patch');
    checkCancelled();
    const trimmed =
      input.mode === 'plane' && input.planeOrigin && input.planeNormal
        ? trimSurfaceByPlane(
            input.surface,
            input.planeOrigin,
            input.planeNormal,
            input.keepSide === 'inside',
          )
        : trimSurfaceByLoop3D(input.surface, input.loop3D ?? [], {
            keepSide: input.keepSide,
            smoothBoundaryIters: input.smoothBoundaryIters,
            anchorCornerIndices: input.anchorCornerIndices,
          });
    return { op: 'trimSurface', trimmed };
  }
  onProgress(45, 'Offsetting and thickening surface');
  checkCancelled();
  const thickened = offsetAndThickenSurface(input.mesh, input.options);
  return { op: 'thickenSurface', thickened };
}
