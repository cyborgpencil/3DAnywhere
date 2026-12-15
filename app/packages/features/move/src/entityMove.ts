import {
  deleteSketchConstraintCommand,
  removeSketchDimensionCommand,
  updateSketchDimensionCommand,
  type Command,
  type NodeId,
  type SketchConstraint,
  type SketchDimension,
  type SketchEntity,
  type SketchNode,
  type Vec2Mm,
} from '@3da/core';
import {
  DRAG_REACH_TOL_MM,
  buildApplySolveCommands,
  distanceMm,
  getEntityDisplayName,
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
      /** Constraints the move broke and removed, e.g. "Tangent to Line 1 removed". */
      readonly note?: string | undefined;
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

const POSITION_CONSTRAINTS: ReadonlySet<string> = new Set([
  'fix',
  'tangent',
  'coincident',
  'concentric',
  'midpoint',
  'symmetric',
  'horizontal',
  'vertical',
]);

const POSITION_DIMENSIONS: ReadonlySet<string> = new Set(['distance', 'distance-x', 'distance-y']);

const RELATION_TITLES: Readonly<Record<string, string>> = {
  fix: 'Fix',
  tangent: 'Tangent',
  coincident: 'Coincident',
  concentric: 'Concentric',
  midpoint: 'Midpoint',
  symmetric: 'Symmetric',
  horizontal: 'Horizontal',
  vertical: 'Vertical',
  distance: 'Distance',
  'distance-x': 'Distance',
  'distance-y': 'Distance',
};

function isDrawnCurveSelection(sketch: SketchNode, entityIds: readonly NodeId[]): boolean {
  return (
    entityIds.length > 0 &&
    entityIds.every((id) => {
      const entity = sketch.entities[id];
      return (entity?.kind === 'circle' || entity?.kind === 'arc') && entity.reference !== true;
    })
  );
}

function isPositionRelation(sketch: SketchNode, relation: Relation): boolean {
  if (relation.source === 'constraint') {
    const kind = sketch.constraints[relation.id]?.kind;
    return kind !== undefined && POSITION_CONSTRAINTS.has(kind);
  }
  const kind = sketch.dimensions[relation.id]?.kind;
  return kind !== undefined && POSITION_DIMENSIONS.has(kind);
}

function relationEntityIds(sketch: SketchNode, relation: Relation): readonly NodeId[] {
  return relation.source === 'dimension'
    ? (sketch.dimensions[relation.id]?.entityIds ?? [])
    : (sketch.constraints[relation.id]?.entityIds ?? []);
}

function holdsInPlace(
  sketch: SketchNode,
  entities: Readonly<Record<NodeId, SketchEntity>>,
  moved: ReadonlySet<NodeId>,
  relations: readonly Relation[],
  suspended: ReadonlySet<NodeId>,
  keep: Relation,
  solver: SketchSolver,
): boolean {
  const drop = new Set<NodeId>();
  for (const relation of relations) {
    if (relation.id === keep.id) continue;
    const internal = !relation.crossing && touchesMoved(sketch, moved, relation);
    if (suspended.has(relation.id) || internal) drop.add(relation.id);
  }
  const result = solver.solve(buildInput(sketch, entities, moved, drop));
  if (!reachedTargets(result, entities, moved) || !result.ok) return false;
  for (const [id, pos] of Object.entries(result.positions)) {
    if (moved.has(id)) continue;
    const entity = entities[id];
    if (entity?.kind !== 'point') continue;
    if (distanceMm(pos, { x: entity.xMm, y: entity.yMm }) > DRAG_REACH_TOL_MM) return false;
  }
  return true;
}

function removalLabel(
  sketch: SketchNode,
  relation: Relation,
  curveIds: ReadonlySet<NodeId>,
  moved: ReadonlySet<NodeId>,
): string {
  const kind =
    relation.source === 'constraint'
      ? sketch.constraints[relation.id]?.kind
      : sketch.dimensions[relation.id]?.kind;
  const title = RELATION_TITLES[kind ?? ''] ?? 'Constraint';
  const partner = relationEntityIds(sketch, relation).find(
    (id) => !curveIds.has(id) && !moved.has(id),
  );
  const name = partner ? getEntityDisplayName(sketch, partner) : null;
  return name ? `${title} to ${name} removed` : `${title} removed`;
}

function removalNote(labels: readonly string[]): string | undefined {
  if (labels.length === 0) return undefined;
  if (labels.length <= 2) return labels.join(', ');
  const first = labels[0] ?? 'Constraint removed';
  return `${first}, and ${String(labels.length - 1)} more removed`;
}

/**
 * A drawn circle or arc translates with its position constraints suspended. Constraints that
 * still hold with every other entity left in place stay. The ones the move broke are deleted
 * in the same command list.
 */
function solveUnlockedCurveMove(
  sketch: SketchNode,
  entityIds: readonly NodeId[],
  delta: Vec2Mm,
  solver: SketchSolver,
  moved: ReadonlySet<NodeId>,
): EntityMoveSolution {
  const relations = collectRelations(sketch, moved);
  const entities = shiftEntities(sketch, moved, delta);
  const suspended = relations.filter(
    (relation) => (relation.crossing || relation.anchoring) && isPositionRelation(sketch, relation),
  );
  const suspendedIds = new Set(suspended.map((relation) => relation.id));
  const broken = suspended.filter(
    (relation) => !holdsInPlace(sketch, entities, moved, relations, suspendedIds, relation, solver),
  );
  const base = commandsFor(sketch, entities);
  if (!base.ok) return base;
  const deletes = broken.map((relation) =>
    relation.source === 'constraint'
      ? deleteSketchConstraintCommand(sketch.id, relation.id)
      : removeSketchDimensionCommand(sketch.id, relation.id),
  );
  const curveIds = new Set(entityIds);
  const note = removalNote(
    broken.map((relation) => removalLabel(sketch, relation, curveIds, moved)),
  );
  return {
    ok: true,
    commands: [...base.commands, ...deletes],
    positions: base.positions,
    ...(note ? { note } : {}),
  };
}

/**
 * Returns anchoring blocker IDs (fix constraints or locked single-point X/Y dimensions) for a
 * sketch entity selection, ignoring reference geometry and drawn circles/arcs (which unlock curve
 * position constraints automatically on Move).
 */
export function findMoveAnchoringBlockerIds(
  sketch: SketchNode,
  entityIds: readonly NodeId[],
): readonly NodeId[] {
  const moved = collectMovedPointIds(sketch, entityIds);
  if (
    entityIds.some((id) => sketch.entities[id]?.reference === true) ||
    [...moved].some((id) => sketch.entities[id]?.reference === true) ||
    isDrawnCurveSelection(sketch, entityIds)
  ) {
    return [];
  }
  const anchors = collectRelations(sketch, moved).filter((r) => r.anchoring);
  return orderBlockers(anchors);
}

/**
 * Builds document commands that unlock blocking sketch dimensions (keeping their geometry values)
 * and remove blocking constraints so a blocked entity Move can proceed in one undo step.
 */
export function buildUnlockMoveBlockersCommands(
  sketch: SketchNode,
  blockerIds: readonly NodeId[],
): readonly Command[] {
  const cmds: Command[] = [];
  const seen = new Set<NodeId>();
  for (const id of blockerIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const dim = sketch.dimensions[id];
    if (dim) {
      if (dim.locked && !dim.reference) {
        cmds.push(updateSketchDimensionCommand(sketch.id, id, { locked: false }));
      }
      continue;
    }
    if (sketch.constraints[id]) {
      cmds.push(deleteSketchConstraintCommand(sketch.id, id));
    }
  }
  return cmds;
}

/**
 * Moves sketch entities in their plane. A translation keeps every relation among the moved points,
 * so only relations that tie moved geometry to geometry that stays are solved (with the moved
 * points pinned at their targets). A fix or a typed X / Y position on a moved point blocks the
 * move, as does a locked relation the solver cannot satisfy; the blockers are named so the
 * existing blocked-move wording can describe them. A drawn circle or arc is the exception: its
 * position constraints are suspended, and only the ones the move breaks are removed.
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
  if (isDrawnCurveSelection(sketch, entityIds)) {
    return solveUnlockedCurveMove(sketch, entityIds, delta, solver, moved);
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
