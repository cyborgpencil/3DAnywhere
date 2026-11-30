import { getComponentNode, type ProjectDocument } from '@3da/core';

/** Stable signature of feature and sketch geometry that should trigger a committed rebuild. */
export function rebuildSignature(doc: ProjectDocument): string {
  const component = getComponentNode(doc, doc.activeComponentId);
  const features = (component?.features ?? []).map((feature) => ({
    id: feature.id,
    kind: feature.kind,
    suppressed: feature.suppressed,
    distanceMm: feature.distanceMm,
    direction: feature.direction,
    thicknessMm: feature.thicknessMm ?? 0,
    sketchId: feature.sketchId,
    profileId: feature.profileId,
    targets: feature.kind === 'cut' ? feature.targetBodyIds : [],
  }));
  const sketches = Object.values(doc.nodes)
    .filter((node) => node.kind === 'sketch')
    .map((node) => ({
      id: node.id,
      // Full entity records, so point moves (node drag, solver moves) and circle or arc edits
      // rebuild the solid, not only added or removed entities.
      entities: Object.entries(node.entities).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
      dimensions: Object.entries(node.dimensions).map(([id, dim]) => [id, dim.value]),
    }));
  return JSON.stringify({
    active: doc.activeComponentId,
    rollback: component?.rollback ?? null,
    features,
    sketches,
  });
}
