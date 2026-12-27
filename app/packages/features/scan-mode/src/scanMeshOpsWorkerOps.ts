import { defeatureSelectedRegion, smoothOpenBoundaryWithAnchors } from './scanDefeature';
import { concatAlignedScans, voxelRemeshScans } from './scanMergeRemesh';
import { buildPointCloudData } from './scanParsers';
import { segmentMeshRegions } from './scanSegment';
import type { ScanWorkerJobInput, ScanWorkerJobOutput } from './scanTypes';

export type ScanMeshOpsWorkerInput = Extract<
  ScanWorkerJobInput,
  { readonly op: 'defeature' | 'smoothBoundary' | 'mergeScans' | 'segmentMesh' }
>;

export function runScanMeshOpsWorkerOp(
  input: ScanMeshOpsWorkerInput,
  onProgress: (done: number, message: string) => void,
  checkCancelled: () => void,
): ScanWorkerJobOutput {
  if (input.op === 'defeature') {
    onProgress(35, 'Removing detail and fairing patch');
    checkCancelled();
    const base = buildPointCloudData(
      input.mesh.positions,
      input.mesh.normals,
      undefined,
      input.mesh,
    );
    const res = defeatureSelectedRegion(
      base,
      input.selectedTriangles,
      input.expandRings,
      input.fairingPasses,
    );
    return {
      op: 'defeature',
      cloud: res.cloud,
      removedTriangles: res.removedTriangles,
      filledHoles: res.filledHoles,
      addedTriangles: res.addedTriangles,
    };
  }
  if (input.op === 'smoothBoundary') {
    onProgress(45, 'Smoothing open boundaries');
    checkCancelled();
    const base = buildPointCloudData(
      input.mesh.positions,
      input.mesh.normals,
      undefined,
      input.mesh,
    );
    const res = smoothOpenBoundaryWithAnchors(
      base,
      input.anchorVertexIndices,
      input.iterations,
      input.strength,
    );
    return {
      op: 'smoothBoundary',
      cloud: res.cloud,
      smoothedVertices: res.smoothedVertices,
      loopCount: res.loopCount,
    };
  }
  if (input.op === 'mergeScans') {
    onProgress(
      30,
      input.mode === 'remesh' ? 'Fusing scans into uniform mesh' : 'Concatenating scans',
    );
    checkCancelled();
    const res =
      input.mode === 'concat'
        ? concatAlignedScans(input.layers)
        : voxelRemeshScans(input.layers, {
            preset: input.preset,
            voxelMm: input.voxelMm,
            onProgress: (pct) => {
              onProgress(pct, 'Remeshing merged scans');
            },
            checkCancelled,
          });
    return {
      op: 'mergeScans',
      cloud: res.cloud,
      mode: res.mode,
      inputLayerCount: res.inputLayerCount,
      triangleCount: res.triangleCount,
      voxelMm: res.voxelMm,
    };
  }
  onProgress(40, 'Segmenting mesh regions');
  checkCancelled();
  return { op: 'segmentMesh', segmentation: segmentMeshRegions(input.mesh, input.angleDeg) };
}
