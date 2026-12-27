import type { NodeId } from '@3da/core';
import type { ScanMeshData } from '../../../features/scan-mode/src/scanTypes';
import type { AppRuntime } from '../runtime';

/**
 * Dynamically imports `@3da/mesh` and `meshSessionHelpers` to commit a fitted surface patch
 * or thickened solid as a shared `BodyNode` mesh body without eagerly bundling `@3da/mesh`.
 */
export async function commitSurfaceMeshBodyDynamic(
  runtime: AppRuntime,
  name: string,
  mesh: ScanMeshData,
  existingBodyId?: NodeId | null,
): Promise<NodeId> {
  const [{ polygonMeshFromTessellation }, { commitMeshEditVersion, createAndCommitMeshBody }] =
    await Promise.all([import('@3da/mesh'), import('../meshMode/meshSessionHelpers')]);
  const poly = polygonMeshFromTessellation(mesh.positions, mesh.indices);
  if (existingBodyId) {
    const existing = runtime.store.getDocument().nodes[existingBodyId];
    if (existing?.kind === 'body' && existing.geometry === 'mesh' && existing.meshRef) {
      commitMeshEditVersion(runtime, existing, poly, `Update ${name}`);
      return existingBodyId;
    }
  }
  return createAndCommitMeshBody(runtime, name, poly, 'converted');
}
