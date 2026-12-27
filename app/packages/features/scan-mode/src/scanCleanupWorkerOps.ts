import {
  clipMeshByPlane,
  deleteSelectedTriangles,
  removeFloatingFragments,
} from './scanCleanupOps';
import {
  analyzeScanMesh,
  fillScanMeshHoles,
  fixScanMeshNormals,
  taubinSmoothMesh,
} from './scanMeshRepair';
import { buildPointCloudData } from './scanParsers';
import type { ScanWorkerJobInput, ScanWorkerJobOutput } from './scanTypes';

export type ScanCleanupWorkerInput = Extract<
  ScanWorkerJobInput,
  {
    op:
      | 'deleteSelection'
      | 'clipPlane'
      | 'removeFragments'
      | 'analyzeRepair'
      | 'fillHoles'
      | 'fixNormals'
      | 'smooth';
  }
>;

/** Runs Phase 2 cleanup, repair, and smoothing worker ops against an indexed mesh payload. */
export function runScanCleanupWorkerOp(
  input: ScanCleanupWorkerInput,
  onProgress: (done: number, message: string) => void,
  checkCancelled: () => void,
): ScanWorkerJobOutput {
  const baseCloud = buildPointCloudData(
    input.mesh.positions,
    input.mesh.normals,
    undefined,
    input.mesh,
  );
  checkCancelled();
  switch (input.op) {
    case 'deleteSelection': {
      onProgress(50, 'Deleting selected region');
      const res = deleteSelectedTriangles(baseCloud, input.selectedTriangles);
      return { op: 'deleteSelection', cloud: res.cloud, removedTriangles: res.removedTriangles };
    }
    case 'clipPlane': {
      onProgress(50, 'Clipping mesh by plane');
      const res = clipMeshByPlane(baseCloud, input.axis, input.offsetMm, input.keepSide);
      return { op: 'clipPlane', cloud: res.cloud, clippedTriangles: res.clippedTriangles };
    }
    case 'removeFragments': {
      onProgress(50, 'Removing floating fragments');
      const res = removeFloatingFragments(baseCloud, input.maxTriCount);
      return {
        op: 'removeFragments',
        cloud: res.cloud,
        removedFragments: res.removedFragments,
        removedTriangles: res.removedTriangles,
      };
    }
    case 'analyzeRepair': {
      onProgress(50, 'Analyzing mesh diagnostics');
      const diag = analyzeScanMesh(input.mesh.positions, input.mesh.indices);
      return {
        op: 'analyzeRepair',
        report: {
          holes: diag.holes.map((h) => ({
            id: h.id,
            edgeCount: h.edgeCount,
            perimeterMm: h.perimeterMm,
            centroidMm: h.centroidMm,
          })),
          nonManifoldEdges: diag.nonManifoldEdges,
          flippedEdges: diag.flippedEdges,
          componentCount: diag.componentCount,
          isWatertight: diag.isWatertight,
        },
      };
    }
    case 'fillHoles': {
      onProgress(55, 'Filling mesh holes');
      const res = fillScanMeshHoles(baseCloud, {
        maxHoleEdges: input.maxHoleEdges,
        holeIndex: input.holeIndex,
      });
      return {
        op: 'fillHoles',
        cloud: res.cloud,
        filledHoleCount: res.filledHoleCount,
        addedTriangles: res.addedTriangles,
      };
    }
    case 'fixNormals': {
      onProgress(55, 'Fixing face normals');
      const res = fixScanMeshNormals(baseCloud);
      return { op: 'fixNormals', cloud: res.cloud, flippedCount: res.flippedCount };
    }
    case 'smooth': {
      onProgress(55, 'Smoothing mesh surface');
      const cloud = taubinSmoothMesh(baseCloud, {
        iterations: input.iterations,
        selectedTriangles: input.selectedTriangles,
      });
      return { op: 'smooth', cloud };
    }
  }
}
