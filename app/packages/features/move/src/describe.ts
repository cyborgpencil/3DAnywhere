import type { ProjectDocument } from '@3da/core';
import type { MoveSelection } from './types';

function nameOf(doc: ProjectDocument, id: string): string | null {
  return doc.nodes[id]?.name ?? null;
}

function solidName(doc: ProjectDocument, id: string): string {
  const stripped =
    id.startsWith('mesh:') || id.startsWith('import:') ? id.slice(id.indexOf(':') + 1) : id;
  const body = Object.values(doc.nodes).find(
    (n) => n.kind === 'body' && (n.sourceFeatureId === id || n.id === id || n.id === stripped),
  );
  return body?.name ?? 'Solid';
}

/** Short name of the current selection for the hint pill ("Sketch 2", "4 entities", "2 objects"). */
export function describeMoveSelection(doc: ProjectDocument, selection: MoveSelection): string {
  const names: string[] = [];
  for (const id of selection.solids) names.push(solidName(doc, id));
  for (const id of [...selection.sketches, ...selection.planes]) {
    names.push(nameOf(doc, id) ?? 'Object');
  }
  const { entities } = selection;
  if (entities !== null && entities.entityIds.length > 0) {
    const sketch = doc.nodes[entities.sketchId];
    const count =
      sketch?.kind === 'sketch'
        ? entities.entityIds.filter((id) => sketch.entities[id] !== undefined).length
        : entities.entityIds.length;
    if (names.length === 0) return `${String(count)} ${count === 1 ? 'entity' : 'entities'}`;
    names.push(`${String(count)} ${count === 1 ? 'entity' : 'entities'}`);
  }
  const [first] = names;
  return names.length === 1 && first !== undefined ? first : `${String(names.length)} objects`;
}
