import { getMeshBodies, type BodyNode, type ProjectDocument, type Vec3Mm } from '@3da/core';
import { triangulate } from '@3da/mesh';
import type { ScanPartCheckSource } from '../../../features/scan-mode/src/scanValidationTypes';
import {
  applySolidMovesToImportedMesh,
  applySolidMovesToPositions,
  collectActiveSolidMovesForBody,
} from '../model/importedBodyTransforms';
import { getImportedBodies } from '../files/importRegistry';
import { meshHandleId } from '../meshMode/meshHandleIds';
import { getMeshStore } from '../meshMode/meshRegistry';
import type { AppRuntime } from '../runtime';

/** Collects finished part bodies (B-rep solids, imported meshes, mesh bodies), excluding reference scans. */
export function listFinishedPartCheckSources(
  runtime: AppRuntime,
  doc: ProjectDocument,
): readonly ScanPartCheckSource[] {
  const out: ScanPartCheckSource[] = [];
  const byFeature = new Map<string, BodyNode>();
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body' && node.sourceFeatureId) {
      byFeature.set(node.sourceFeatureId, node);
    }
  }
  for (const view of runtime.model.rebuild.getMeshes()) {
    if (view.mesh.indices.length < 3) continue;
    const node = view.featureId ? byFeature.get(view.featureId) : undefined;
    if (node && !node.visible) continue;
    out.push({
      id: `brep:${node?.id ?? view.handleId}`,
      name: node?.name ?? view.handleId,
      kind: 'brep',
      featureId: view.featureId ?? undefined,
      mesh: {
        positions: view.mesh.positionsMm,
        indices: view.mesh.indices,
        normals: view.mesh.normals,
      },
    });
  }
  for (const rec of getImportedBodies()) {
    const node = doc.nodes[rec.bodyId];
    if (node?.kind === 'body' && !node.visible) continue;
    const moves = collectActiveSolidMovesForBody(doc, rec.bodyId, rec.kernelHandleId ?? rec.bodyId);
    const moved = applySolidMovesToImportedMesh(rec.mesh, moves);
    out.push({
      id: `imp:${rec.bodyId}`,
      name: node?.name ?? rec.fileName,
      kind: rec.kernelHandleId ? 'brep' : 'imported-mesh',
      mesh: { positions: moved.positionsMm, indices: moved.indices },
    });
  }
  const meshStore = getMeshStore();
  for (const body of getMeshBodies(doc)) {
    if (!body.visible || !body.meshRef) continue;
    const poly = meshStore.get(body.meshRef);
    if (!poly) continue;
    const tri = triangulate(poly);
    const moves = collectActiveSolidMovesForBody(doc, body.id, meshHandleId(body.id));
    const moved = applySolidMovesToPositions(poly.positionsMm, moves);
    out.push({
      id: `mesh:${body.id}`,
      name: body.name,
      kind: 'mesh-body',
      mesh: { positions: moved, indices: tri.indices },
    });
  }
  return out;
}

/** Moves the active camera target to an issue coordinate without resetting projection or view angle. */
export function zoomCameraToIssuePoint(runtime: AppRuntime, ptMm: Vec3Mm): void {
  const cam = runtime.store.getCamera();
  const dx = cam.position.x - cam.target.x;
  const dy = cam.position.y - cam.target.y;
  const dz = cam.position.z - cam.target.z;
  const dist = Math.hypot(dx, dy, dz) || 80;
  const zoomDist = Math.min(dist, 65);
  const scale = zoomDist / dist;
  runtime.store.setCamera({
    ...cam,
    target: { x: ptMm.x, y: ptMm.y, z: ptMm.z },
    position: { x: ptMm.x + dx * scale, y: ptMm.y + dy * scale, z: ptMm.z + dz * scale },
  });
  runtime.store.flushCameraNotifications();
}
