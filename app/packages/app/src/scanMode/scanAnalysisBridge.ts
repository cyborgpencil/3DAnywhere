import { getScanNodes, type BodyNode, type ProjectDocument } from '@3da/core';
import type { ScanAnalysisSourceItem } from '../../../features/scan-mode/src/scanAnalysisTypes';
import type { AppRuntime } from '../runtime';
import { getScanRecordForNode } from './scanRegistry';

/**
 * Lists all analyzable mesh sources across Scan Mode (`ScanNode` with triangle mesh)
 * and Parts Mode (cached B-rep solid tessellations from `runtime.model.rebuild.getMeshes()`).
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
  return out;
}
