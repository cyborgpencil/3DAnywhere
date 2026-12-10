import type { CamStockSetup, ProjectDocument } from '@3da/core';

function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Deterministic geometry + setup hash used to detect stale CAM toolpaths (`Recalc` badge). */
export function computeCamGeometryHash(doc: ProjectDocument, setup: CamStockSetup): string {
  const parts: string[] = [
    setup.machine,
    setup.wcsCode,
    setup.wcsOrigin,
    String(setup.marginXyMm),
    String(setup.marginZTopMm),
    String(setup.marginZBottomMm),
  ];
  const nodeIds = Object.keys(doc.nodes).sort();
  for (const id of nodeIds) {
    const node = doc.nodes[id];
    if (!node) continue;
    if (node.kind === 'sketch') {
      const entIds = Object.keys(node.entities).sort();
      parts.push(`sk:${id}:${String(entIds.length)}`);
      for (const eid of entIds) {
        const ent = node.entities[eid];
        if (!ent) continue;
        if (ent.kind === 'point') {
          parts.push(`p:${eid}:${ent.xMm.toFixed(3)},${ent.yMm.toFixed(3)}`);
        } else {
          parts.push(`e:${eid}:${ent.kind}:${ent.construction ? 'c' : 's'}`);
        }
      }
    } else if (node.kind === 'body') {
      parts.push(`b:${id}:${node.sourceFeatureId ?? ''}:${node.visible ? '1' : '0'}`);
    } else if (node.kind === 'component') {
      parts.push(`c:${id}:${String(node.features.length)}`);
      for (const f of node.features) {
        parts.push(`f:${f.id}:${f.kind}:${f.suppressed ? '1' : '0'}`);
      }
    }
  }
  return fnv1a(parts.join('|'));
}
