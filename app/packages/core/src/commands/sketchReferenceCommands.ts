import type { NodeId } from '../document/ids';
import type {
  ProjectDocument,
  SketchCircleEntity,
  SketchLineEntity,
  SketchNode,
  SketchPointEntity,
} from '../document/types';
import { isFaceOutlineReference } from '../document/types';
import { createCommand } from './createCommand';
import { castDraft, type Draft } from './immer';
import { findBreakLinkTargets } from './projectionLink';
import type { Command } from './types';

function requireSketchDraft(draft: Draft<ProjectDocument>, sketchId: NodeId): Draft<SketchNode> {
  const node = draft.nodes[sketchId];
  if (node?.kind !== 'sketch') {
    throw new Error(`Sketch "${sketchId}" does not exist.`);
  }
  return node;
}

function referencesMatchExisting(
  sketch: Draft<SketchNode>,
  points: readonly SketchPointEntity[],
  lines: readonly SketchLineEntity[],
  circles: readonly SketchCircleEntity[],
): boolean {
  const nextIds = new Set<NodeId>([
    ...points.map((p) => p.id),
    ...lines.map((l) => l.id),
    ...circles.map((c) => c.id),
  ]);
  let existingCount = 0;
  for (const entity of Object.values(sketch.entities)) {
    if (!isFaceOutlineReference(entity)) continue;
    existingCount += 1;
    if (!nextIds.has(entity.id)) return false;
  }
  if (existingCount !== nextIds.size) return false;
  for (const pt of points) {
    const cur = sketch.entities[pt.id];
    if (
      cur?.kind !== 'point' ||
      cur.reference !== true ||
      Math.abs(cur.xMm - pt.xMm) > 1e-6 ||
      Math.abs(cur.yMm - pt.yMm) > 1e-6
    ) {
      return false;
    }
  }
  for (const ln of lines) {
    const cur = sketch.entities[ln.id];
    if (
      cur?.kind !== 'line' ||
      cur.reference !== true ||
      cur.startPointId !== ln.startPointId ||
      cur.endPointId !== ln.endPointId
    ) {
      return false;
    }
  }
  for (const cir of circles) {
    const cur = sketch.entities[cir.id];
    if (
      cur?.kind !== 'circle' ||
      cur.reference !== true ||
      cur.centerPointId !== cir.centerPointId ||
      Math.abs(cur.diameterMm - cir.diameterMm) > 1e-6
    ) {
      return false;
    }
  }
  return true;
}

/** Updates a sketch's locked face-outline reference points, lines, and circles in place. */
export function syncSketchReferencesCommand(
  sketchId: NodeId,
  points: readonly SketchPointEntity[],
  lines: readonly SketchLineEntity[],
  circles: readonly SketchCircleEntity[] = [],
): Command {
  return createCommand('sketch.syncReferences', 'Update face references', (draft) => {
    const sketch = requireSketchDraft(draft, sketchId);
    if (referencesMatchExisting(sketch, points, lines, circles)) return;
    const nextIds = new Set<NodeId>([
      ...points.map((p) => p.id),
      ...lines.map((l) => l.id),
      ...circles.map((c) => c.id),
    ]);
    const removedIds = new Set<NodeId>();
    for (const [id, entity] of Object.entries(sketch.entities)) {
      if (isFaceOutlineReference(entity) && !nextIds.has(id)) {
        removedIds.add(id);
        Reflect.deleteProperty(sketch.entities, id);
      }
    }
    if (removedIds.size > 0) {
      for (const [id, dim] of Object.entries(sketch.dimensions)) {
        if (dim.entityIds.some((eid) => removedIds.has(eid))) {
          Reflect.deleteProperty(sketch.dimensions, id);
        }
      }
      for (const [id, con] of Object.entries(sketch.constraints)) {
        if (con.entityIds.some((eid) => removedIds.has(eid))) {
          Reflect.deleteProperty(sketch.constraints, id);
        }
      }
    }
    for (const pt of points) {
      sketch.entities[pt.id] = castDraft({ ...pt, construction: false, reference: true });
    }
    for (const ln of lines) {
      sketch.entities[ln.id] = castDraft({ ...ln, construction: false, reference: true });
    }
    for (const cir of circles) {
      sketch.entities[cir.id] = castDraft({ ...cir, construction: false, reference: true });
    }
  });
}

/** One point of a linked projection that follows its body edge to a new place. */
export type ProjectionPointMove = {
  readonly pointId: NodeId;
  readonly xMm: number;
  readonly yMm: number;
};

/** Marks a linked projected entity fixed (its edge is gone) or linked again. */
export type ProjectionStaleFlag = { readonly entityId: NodeId; readonly stale: boolean };

/** Moves linked projected points and flips their fixed-copy flag after a rebuild. */
export function syncSketchProjectionsCommand(
  sketchId: NodeId,
  moves: readonly ProjectionPointMove[],
  flags: readonly ProjectionStaleFlag[],
): Command {
  return createCommand('sketch.syncProjections', 'Update projected geometry', (draft) => {
    const sketch = requireSketchDraft(draft, sketchId);
    for (const move of moves) {
      const point = sketch.entities[move.pointId];
      if (point?.kind !== 'point') continue;
      point.xMm = move.xMm;
      point.yMm = move.yMm;
    }
    for (const flag of flags) {
      const entity = sketch.entities[flag.entityId];
      if (entity?.kind !== 'point' && entity?.kind !== 'line') continue;
      if (entity.projectedFrom === undefined) continue;
      entity.projectedFrom.stale = flag.stale;
    }
  });
}

/** Turns linked projected lines (and their two endpoints) into ordinary editable copies. */
export function breakProjectionLinkCommand(
  sketchId: NodeId,
  entityIds: readonly NodeId[],
): Command {
  return createCommand('sketch.breakProjectionLink', 'Break link', (draft) => {
    const sketch = requireSketchDraft(draft, sketchId);
    const { lineIds, pointIds } = findBreakLinkTargets(sketch, entityIds);
    if (lineIds.length === 0 && pointIds.length === 0) return;
    for (const id of [...lineIds, ...pointIds]) {
      const ent = sketch.entities[id];
      if (ent?.kind !== 'line' && ent?.kind !== 'point') continue;
      Reflect.deleteProperty(ent, 'projectedFrom');
      Reflect.deleteProperty(ent, 'reference');
    }
  });
}
