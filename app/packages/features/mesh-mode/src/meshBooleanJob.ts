import Module from 'manifold-3d';
import manifoldWasmUrl from 'manifold-3d/manifold.wasm?url';
import {
  ComputeJobCancelledError,
  type ComputeWorkerJobContext,
  type JobHandle,
  type JobManager,
  type JobProgress,
} from '@3da/compute';
import { checkTriangleBudget, createPolygonMesh, meshDiagnostics, triangulate } from '@3da/mesh';
import type { MeshBooleanJobInput, MeshBooleanJobOutput } from './meshBooleanTypes';

export const MESH_BOOLEAN_JOB_KIND = 'mesh-mode.boolean';

type ManifoldModule = Awaited<ReturnType<typeof Module>>;

let manifoldPromise: Promise<ManifoldModule> | null = null;

function isNodeRuntime(): boolean {
  return typeof process !== 'undefined' && Boolean(process.versions.node);
}

async function getManifoldModule(): Promise<ManifoldModule> {
  if (!manifoldPromise) {
    const opts = isNodeRuntime()
      ? undefined
      : {
          locateFile: () => manifoldWasmUrl,
        };
    manifoldPromise = Module(opts).then((mod) => {
      mod.setup();
      return mod;
    });
  }
  return manifoldPromise;
}

function assertWatertightInput(
  label: string,
  positionsMm: Float32Array,
  faceOffsets: Uint32Array,
  faceIndices: Uint32Array,
) {
  const poly = createPolygonMesh(positionsMm, faceOffsets, faceIndices);
  const diag = meshDiagnostics(poly);
  if (!diag.watertight) {
    throw new Error(
      `Non-manifold input (${label}): fill or close open boundaries (${String(diag.boundaryEdgeCount)} boundary, ${String(diag.nonManifoldEdgeCount)} non-manifold edges) before Boolean.`,
    );
  }
  return poly;
}

function checkCancel(context: ComputeWorkerJobContext): void {
  if (context.isCancelled()) {
    throw new ComputeJobCancelledError('cancelled');
  }
}

/** Runs a manifold-3d Boolean on two watertight polygon meshes inside the compute worker. */
export async function runMeshBooleanJob(
  input: MeshBooleanJobInput,
  context: ComputeWorkerJobContext,
): Promise<MeshBooleanJobOutput> {
  context.onProgress(10, 100, 'Validating mesh topology');
  checkCancel(context);

  const targetPoly = assertWatertightInput(
    'Target',
    input.targetPositionsMm,
    input.targetFaceOffsets,
    input.targetFaceIndices,
  );
  const toolPoly = assertWatertightInput(
    'Tool',
    input.toolPositionsMm,
    input.toolFaceOffsets,
    input.toolFaceIndices,
  );

  context.onProgress(30, 100, 'Loading manifold engine');
  checkCancel(context);
  const mod = await getManifoldModule();
  checkCancel(context);

  const targetTri = triangulate(targetPoly);
  const toolTri = triangulate(toolPoly);

  context.onProgress(55, 100, `Running mesh ${input.op}`);
  const targetMesh = new mod.Mesh({
    numProp: 3,
    vertProperties: targetPoly.positionsMm,
    triVerts: targetTri.indices,
  });
  const toolMesh = new mod.Mesh({
    numProp: 3,
    vertProperties: toolPoly.positionsMm,
    triVerts: toolTri.indices,
  });
  targetMesh.merge();
  toolMesh.merge();

  const targetManifold = new mod.Manifold(targetMesh);
  const toolManifold = new mod.Manifold(toolMesh);
  let resultManifold: ReturnType<typeof targetManifold.add> | null = null;
  try {
    checkCancel(context);
    resultManifold =
      input.op === 'union'
        ? targetManifold.add(toolManifold)
        : input.op === 'subtract'
          ? targetManifold.subtract(toolManifold)
          : targetManifold.intersect(toolManifold);
    checkCancel(context);
    context.onProgress(85, 100, 'Extracting result mesh');
    const outMesh = resultManifold.getMesh();
    const positionsMm = new Float32Array(outMesh.vertProperties);
    const indices = new Uint32Array(outMesh.triVerts);
    const triangleCount = indices.length / 3;
    if (checkTriangleBudget(triangleCount) === 'refuse') {
      throw new Error('Boolean result exceeds the 2,000,000 triangle limit.');
    }
    context.onProgress(100, 100, 'Done');
    return { positionsMm, indices, triangleCount };
  } finally {
    resultManifold?.delete();
    toolManifold.delete();
    targetManifold.delete();
  }
}

export type MeshBooleanRunner = {
  readonly run: (
    key: string,
    input: MeshBooleanJobInput,
    onProgress?: (progress: JobProgress) => void,
  ) => JobHandle<MeshBooleanJobOutput>;
};

/** Creates a JobManager-backed Mesh Boolean runner on the `'commit'` lane. */
export function createMeshBooleanRunner(compute: JobManager): MeshBooleanRunner {
  return {
    run: (key, input, onProgress) =>
      compute.submit<MeshBooleanJobInput, MeshBooleanJobOutput>({
        kind: MESH_BOOLEAN_JOB_KIND,
        key,
        lane: 'commit',
        input,
        onProgress,
      }),
  };
}
