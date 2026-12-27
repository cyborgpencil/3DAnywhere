import { getMeshBodies, getScanNodes, type BodyNode, type ProjectDocument } from '@3da/core';
import { triangulate } from '@3da/mesh';
import type { ScanAnalysisSourceItem } from '../../../features/scan-mode/src/scanAnalysisTypes';
import {
  applySolidMovesToImportedMesh,
  applySolidMovesToPositions,
  collectActiveSolidMovesForBody,
} from '../model/importedBodyTransforms';
import { getImportedBodies } from '../files/importRegistry';
import { meshHandleId } from '../meshMode/meshHandleIds';
import { getMeshStore } from '../meshMode/meshRegistry';
import type { AppRuntime } from '../runtime';
import { getScanRecordForNode } from './scanRegistry';

/**
 * Lists all analyzable mesh sources across Scan Mode (`ScanNode` with triangle mesh),
 * Parts Mode (cached B-rep solid tessellations), and mesh bodies (thickened/hybrid Booleans).
 */
export function listAnalysisSources(
  runtime: AppRuntime,
  doc: ProjectDocument,
): readonly ScanAnalysisSourceItem[] {
  const out: ScanAnalysisSourceItem[] = [];
  for (const scan of getScanNodes(doc)) {
    const rec = getScanRecordForNode(scan);
    if (!rec?.cloud.mesh || rec.cloud.mesh.indices.length < 3) continue;
    out.push({
      id: `scan:${scan.id}`,
      label: scan.name,
      kind: 'scan',
      mesh: rec.cloud.mesh,
      transform: scan.transform,
    });
  }
  const bodies = Object.values(doc.nodes).filter(
    (n): n is BodyNode => n.kind === 'body' && n.visible,
  );
  const byFeature = new Map<string, BodyNode>();
  for (const b of bodies) {
    if (b.sourceFeatureId) byFeature.set(b.sourceFeatureId, b);
  }
  for (const view of runtime.model.rebuild.getMeshes()) {
    if (!view.featureId || view.mesh.indices.length < 3) continue;
    const node = byFeature.get(view.featureId);
    if (!node) continue;
    out.push({
      id: `body:${node.id}`,
      label: `${node.name} (Parts)`,
      kind: 'body',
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
    if (moved.indices.length < 3) continue;
    out.push({
      id: `imp:${rec.bodyId}`,
      label: `${node?.name ?? rec.fileName} (Imported)`,
      kind: 'body',
      mesh: { positions: moved.positionsMm, indices: moved.indices },
    });
  }
  const meshStore = getMeshStore();
  for (const body of getMeshBodies(doc)) {
    if (!body.visible || !body.meshRef) continue;
    const poly = meshStore.get(body.meshRef);
    if (!poly) continue;
    const tri = triangulate(poly);
    if (tri.indices.length < 3) continue;
    const moves = collectActiveSolidMovesForBody(doc, body.id, meshHandleId(body.id));
    const moved = applySolidMovesToPositions(poly.positionsMm, moves);
    out.push({
      id: `mesh:${body.id}`,
      label: `${body.name} (Mesh)`,
      kind: 'body',
      mesh: { positions: moved, indices: tri.indices },
    });
  }
  return out;
}
