import type {
  Command,
  NodeId,
  SketchConstraint,
  SketchDimension,
  SketchEntity,
  SketchNode,
  Vec2Mm,
} from '@3da/core';
import {
  DRAG_REACH_TOL_MM,
  buildApplySolveCommands,
  distanceMm,
  type SketchSolveInput,
  type SketchSolver,
} from '@3da/sketch';

/** The points an entity is made of (a point is its own). */
export function entityPointIds(entity: SketchEntity): readonly NodeId[] {
  switch (entity.kind) {
    case 'point':
      return [entity.id];
    case 'line':
      return [entity.startPointId, entity.endPointId];
    case 'circle':
    case 'ellipse':
      return [entity.centerPointId];
    case 'arc':
      return [entity.startPointId, entity.endPointId, entity.midPointId];
    case 'spline':
      return entity.controlPointIds;
  }
}

/** Every point the given entity ids move: lines, arcs and circles bring their points along. */
export function collectMovedPointIds(
  sketch: SketchNode,
  entityIds: readonly NodeId[],
): ReadonlySet<NodeId> {
  const moved = new Set<NodeId>();
  for (const id of entityIds) {
    const entity = sketch.entities[id];
    if (entity === undefined) continue;
    for (const pointId of entityPointIds(entity)) {
      if (sketch.entities[pointId]?.kind === 'point') moved.add(pointId);
    }
  }
  return moved;
}

function relationPoints(sketch: SketchNode, entityIds: readonly NodeId[]): ReadonlySet<NodeId> {
  const points = new Set<NodeId>();
  for (const id of entityIds) {
    const entity = sketch.entities[id];
    if (entity === undefined) continue;
    for (const pointId of entityPointIds(entity)) points.add(pointId);
  }
  return points;
}

type Relation = {
  readonly id: NodeId;
  readonly source: 'dimension' | 'constraint';
  readonly crossing: boolean;
  /** Anchors the moved geometry to the sketch (a fix, or a typed X / Y position). */
  readonly anchoring: boolean;
};

function classify(
  sketch: SketchNode,
  moved: ReadonlySet<NodeId>,
  entityIds: readonly NodeId[],
): { readonly crossing: boolean; readonly touchesMoved: boolean } {
  const points = relationPoints(sketch, entityIds);
  let inside = 0;
  for (const pointId of points) if (moved.has(pointId)) inside += 1;
  return { crossing: inside > 0 && inside < points.size, touchesMoved: inside > 0 };
}

function collectRelations(sketch: SketchNode, moved: ReadonlySet<NodeId>): Relation[] {
  const relations: Relation[] = [];
  for (const dim of Object.values(sketch.dimensions)) {
    if (!dim.locked || dim.reference) continue;
    const { crossing, touchesMoved } = classify(sketch, moved, dim.entityIds);
    const absolute =
      (dim.kind === 'distance-x' || dim.kind === 'distance-y') && dim.entityIds.length === 1;
    relations.push({
      id: dim.id,
      source: 'dimension',
      crossing: crossing || (absolute && touchesMoved),
      anchoring: absolute && touchesMoved,
    });
  }
  for (const con of Object.values(sketch.constraints)) {
    const { crossing, touchesMoved } = classify(sketch, moved, con.entityIds);
    const anchoring = con.kind === 'fix' && touchesMoved;
    relations.push({
      id: con.id,
      source: 'constraint',
      crossing: crossing || anchoring,
      anchoring,
    });
  }
  return relations;
}

export type EntityMoveSolution =
  | {
      readonly ok: true;
      readonly commands: readonly Command[];
      readonly positions: Readonly<Record<NodeId, Vec2Mm>>;
    }
  | { readonly ok: false; readonly blockerIds: readonly NodeId[] };

function shiftEntities(
  sketch: SketchNode,
  moved: ReadonlySet<NodeId>,
  delta: Vec2Mm,
): Record<NodeId, SketchEntity> {
  const entities: Record<NodeId, SketchEntity> = {};
  for (const [id, entity] of Object.entries(sketch.entities)) {
    entities[id] =
      entity.kind === 'point' && moved.has(id)
        ? { ...entity, xMm: entity.xMm + delta.x, yMm: entity.yMm + delta.y }
        : entity;
  }
  return entities;
}

function pinDimensions(
  entities: Readonly<Record<NodeId, SketchEntity>>,
  moved: ReadonlySet<NodeId>,
): Record<NodeId, SketchDimension> {
  const pins: Record<NodeId, SketchDimension> = {};
  for (const id of moved) {
    const entity = entities[id];
    if (entity?.kind !== 'point') continue;
    const base = { entityIds: [id], locked: true, reference: false, labelOffsetMm: { x: 0, y: 0 } };
    pins[`__move_x:${id}`] = {
      ...base,
      id: `__move_x:${id}`,
      kind: 'distance-x',
      value: entity.xMm,
    };
    pins[`__move_y:${id}`] = {
      ...base,
      id: `__move_y:${id}`,
      kind: 'distance-y',
      value: entity.yMm,
    };
  }
  return pins;
}

function buildInput(
  sketch: SketchNode,
  entities: Readonly<Record<NodeId, SketchEntity>>,
  moved: ReadonlySet<NodeId>,
  dropIds: ReadonlySet<NodeId>,
): SketchSolveInput {
  const constraints: Record<NodeId, SketchConstraint> = {};
  for (const [id, con] of Object.entries(sketch.constraints)) {
    if (!dropIds.has(id)) constraints[id] = con;
  }
  const dimensions: Record<NodeId, SketchDimension> = {};
  for (const [id, dim] of Object.entries(sketch.dimensions)) {
    if (!dropIds.has(id)) dimensions[id] = dim;
  }
  return {
    entities,
    constraints,
    dimensions: { ...dimensions, ...pinDimensions(entities, moved) },
  };
}

function reachedTargets(
  result: ReturnType<SketchSolver['solve']>,
  entities: Readonly<Record<NodeId, SketchEntity>>,
  moved: ReadonlySet<NodeId>,
): boolean {
  if (!result.ok) return false;
  for (const id of moved) {
    const target = entities[id];
    const reached = result.positions[id];
    if (target?.kind !== 'point' || reached === undefined) return false;
    if (distanceMm(reached, { x: target.xMm, y: target.yMm }) > DRAG_REACH_TOL_MM) return false;
  }
  return true;
}

function touchesMoved(sketch: SketchNode, moved: ReadonlySet<NodeId>, relation: Relation): boolean {
  const entityIds =
    relation.source === 'dimension'
      ? (sketch.dimensions[relation.id]?.entityIds ?? [])
      : (sketch.constraints[relation.id]?.entityIds ?? []);
  return classify(sketch, moved, entityIds).touchesMoved;
}

function orderBlockers(relations: readonly Relation[]): NodeId[] {
  const dims = relations.filter((r) => r.source === 'dimension');
  const cons = relations.filter((r) => r.source === 'constraint');
  return [...dims, ...cons].map((r) => r.id);
}

/** Solved positions for the points that stayed; the moved points keep their exact targets. */
function withSolvedPositions(
  entities: Record<NodeId, SketchEntity>,
  moved: ReadonlySet<NodeId>,
  positions: Readonly<Record<NodeId, Vec2Mm>>,
): Record<NodeId, SketchEntity> {
  const next: Record<NodeId, SketchEntity> = {};
  for (const [id, entity] of Object.entries(entities)) {
    const pos = positions[id];
    next[id] =
      entity.kind === 'point' && pos !== undefined && !moved.has(id)
        ? { ...entity, xMm: pos.x, yMm: pos.y }
        : entity;
  }
  return next;
}

function commandsFor(
  sketch: SketchNode,
  entities: Readonly<Record<NodeId, SketchEntity>>,
): EntityMoveSolution {
  const positions: Record<NodeId, Vec2Mm> = {};
  for (const [id, entity] of Object.entries(entities)) {
    if (entity.kind === 'point') positions[id] = { x: entity.xMm, y: entity.yMm };
  }
  return {
    ok: true,
    commands: buildApplySolveCommands(sketch, { ok: true, positions }),
    positions,
  };
}

/**
 * Moves sketch entities in their plane. A translation keeps every relation among the moved points,
 * so only relations that tie moved geometry to geometry that stays are solved (with the moved
 * points pinned at their targets). A fix or a typed X / Y position on a moved point blocks the
 * move, as does a locked relation the solver cannot satisfy; the blockers are named so the
 * existing blocked-move wording can describe them.
 */
export function solveEntityMove(
  sketch: SketchNode,
  entityIds: readonly NodeId[],
  delta: Vec2Mm,
  solver: SketchSolver,
): EntityMoveSolution {
  const moved = collectMovedPointIds(sketch, entityIds);
  if (
    entityIds.some((id) => sketch.entities[id]?.reference === true) ||
    [...moved].some((id) => sketch.entities[id]?.reference === true)
  ) {
    return { ok: false, blockerIds: [] };
  }
  const relations = collectRelations(sketch, moved);
  const anchors = relations.filter((r) => r.anchoring);
  if (anchors.length > 0) return { ok: false, blockerIds: orderBlockers(anchors) };
  const entities = shiftEntities(sketch, moved, delta);
  const crossing = relations.filter((r) => r.crossing);
  if (crossing.length === 0) return commandsFor(sketch, entities);
  const internal = relations
    .filter((r) => !r.crossing && touchesMoved(sketch, moved, r))
    .map((r) => r.id);
  const solveWith = (drop: readonly NodeId[]) => {
    const input = buildInput(sketch, entities, moved, new Set([...internal, ...drop]));
    const result = solver.solve(input);
    return { result, reached: reachedTargets(result, entities, moved) };
  };
  const first = solveWith([]);
  if (first.reached) {
    return commandsFor(sketch, withSolvedPositions(entities, moved, first.result.positions));
  }
  const ordered = orderBlockers(crossing);
  const single = ordered.find((id) => solveWith([id]).reached);
  return { ok: false, blockerIds: single !== undefined ? [single] : ordered.slice(0, 1) };
}
