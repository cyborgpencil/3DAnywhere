import type { NodeId } from '../document/ids';
import { isContainerNode } from '../document/factory';
import { DEFAULT_SKETCH_LAYER_ID, createDefaultSketchLayer } from '../document/layers';
import type {
  ProjectDocument,
  SketchConstraint,
  SketchDimension,
  SketchEntity,
  SketchLineEntity,
  SketchNode,
  SketchPointEntity,
  SketchSpace,
  Vec2Mm,
} from '../document/types';
import { isFaceOutlineReference } from '../document/types';
import { createCommand } from './createCommand';
import { castDraft, type Draft } from './immer';
import { findBreakLinkTargets } from './projectionLink';
import type { Command } from './types';

export type CreateSketchCommandOptions = {
  readonly id: NodeId;
  readonly name?: string | undefined;
  readonly parentId?: NodeId | undefined;
  readonly planeId?: NodeId | undefined;
  readonly space?: SketchSpace | undefined;
  readonly activate?: boolean | undefined;
};

export type SketchDimensionPatch = {
  readonly value?: number | undefined;
  readonly locked?: boolean | undefined;
  readonly reference?: boolean | undefined;
  readonly labelOffsetMm?: Vec2Mm | undefined;
};

function requireSketchDraft(draft: Draft<ProjectDocument>, sketchId: NodeId): Draft<SketchNode> {
  const node = draft.nodes[sketchId];
  if (node?.kind !== 'sketch') {
    throw new Error(`Sketch "${sketchId}" does not exist.`);
  }
  return node;
}

function findDraftBaseXyPlaneId(
  draft: Draft<ProjectDocument>,
  componentId: NodeId,
): NodeId | undefined {
  for (const node of Object.values(draft.nodes)) {
    if (
      node.kind === 'plane' &&
      node.parentId === componentId &&
      node.source.kind === 'base' &&
      node.source.plane === 'XY'
    ) {
      return node.id;
    }
  }
  for (const node of Object.values(draft.nodes)) {
    if (node.kind === 'plane' && node.source.kind === 'base' && node.source.plane === 'XY') {
      return node.id;
    }
  }
  return undefined;
}

function defaultSketchName(draft: Draft<ProjectDocument>, space?: SketchSpace): string {
  let count = 0;
  for (const node of Object.values(draft.nodes)) {
    if (node.kind === 'sketch' && (space === '3d' ? node.space === '3d' : node.space !== '3d')) {
      count += 1;
    }
  }
  return space === '3d' ? `3D Sketch ${String(count + 1)}` : `Sketch ${String(count + 1)}`;
}

/** Creates a new sketch on a plane (or in 3D space with a fallback XY plane) and activates it. */
export function createSketchCommand(options: CreateSketchCommandOptions): Command {
  return createCommand(
    'sketch.create',
    options.space === '3d' ? 'Create 3D sketch' : 'Create sketch',
    (draft) => {
      if (draft.nodes[options.id]) {
        throw new Error(`Node "${options.id}" already exists.`);
      }
      const parentId = options.parentId ?? draft.activeComponentId;
      const parent = draft.nodes[parentId];
      if (!parent || !isContainerNode(parent)) {
        throw new Error(`Parent "${parentId}" is missing or not a container.`);
      }
      const planeId = options.planeId ?? findDraftBaseXyPlaneId(draft, parentId);
      if (!planeId || draft.nodes[planeId]?.kind !== 'plane') {
        throw new Error('Sketch requires a valid plane.');
      }
      const sketch: SketchNode = {
        id: options.id,
        kind: 'sketch',
        name: options.name ?? defaultSketchName(draft, options.space),
        parentId,
        visible: true,
        locked: false,
        planeId,
        ...(options.space === '3d' ? { space: '3d' } : {}),
        layers: [createDefaultSketchLayer()],
        activeLayerId: DEFAULT_SKETCH_LAYER_ID,
        entities: {},
        dimensions: {},
        constraints: {},
      };
      draft.nodes[options.id] = castDraft(sketch);
      parent.childIds.push(options.id);
      if (options.activate !== false) {
        draft.activeSketchId = options.id;
      }
    },
  );
}

/** Adds a geometry entity to a sketch. */
export function addSketchEntityCommand(sketchId: NodeId, entity: SketchEntity): Command {
  return createCommand('sketch.addEntity', `Add ${entity.kind}`, (draft) => {
    const sketch = requireSketchDraft(draft, sketchId);
    if (sketch.entities[entity.id]) {
      throw new Error(`Entity "${entity.id}" already exists in sketch "${sketchId}".`);
    }
    const nextEntity =
      entity.layerId === undefined &&
      entity.reference !== true &&
      sketch.activeLayerId !== undefined
        ? { ...entity, layerId: sketch.activeLayerId }
        : entity;
    sketch.entities[entity.id] = castDraft(nextEntity);
  });
}

/** Adds multiple geometry entities to a sketch in a single command. */
export function addSketchEntitiesCommand(
  sketchId: NodeId,
  entities: readonly SketchEntity[],
): Command {
  return createCommand('sketch.addEntities', 'Add sketch entities', (draft) => {
    const sketch = requireSketchDraft(draft, sketchId);
    for (const entity of entities) {
      if (sketch.entities[entity.id]) {
        throw new Error(`Entity "${entity.id}" already exists in sketch "${sketchId}".`);
      }
      const nextEntity =
        entity.layerId === undefined &&
        entity.reference !== true &&
        sketch.activeLayerId !== undefined
          ? { ...entity, layerId: sketch.activeLayerId }
          : entity;
      sketch.entities[entity.id] = castDraft(nextEntity);
    }
  });
}

/** Updates a sketch point's coordinates in millimetres. */
export function updateSketchPointCommand(
  sketchId: NodeId,
  pointId: NodeId,
  xMm: number,
  yMm: number,
  zMm?: number,
): Command {
  return createCommand('sketch.movePoint', 'Move sketch point', (draft) => {
    const sketch = requireSketchDraft(draft, sketchId);
    const entity = sketch.entities[pointId];
    if (entity?.kind !== 'point') {
      throw new Error(`Sketch point "${pointId}" does not exist in sketch "${sketchId}".`);
    }
    entity.xMm = xMm;
    entity.yMm = yMm;
    if (zMm !== undefined) {
      entity.zMm = zMm;
    }
  });
}

/** Removes an entity from a sketch. */
export function removeSketchEntityCommand(sketchId: NodeId, entityId: NodeId): Command {
  return createCommand('sketch.removeEntity', 'Remove sketch entity', (draft) => {
    const sketch = requireSketchDraft(draft, sketchId);
    if (!sketch.entities[entityId]) {
      throw new Error(`Entity "${entityId}" does not exist in sketch "${sketchId}".`);
    }
    Reflect.deleteProperty(sketch.entities, entityId);
  });
}

/** Adds a geometric constraint to a sketch. */
export function addSketchConstraintCommand(
  sketchId: NodeId,
  constraint: SketchConstraint,
): Command {
  return createCommand('sketch.addConstraint', `Add ${constraint.kind} constraint`, (draft) => {
    const sketch = requireSketchDraft(draft, sketchId);
    if (sketch.constraints[constraint.id]) {
      throw new Error(`Constraint "${constraint.id}" already exists in sketch "${sketchId}".`);
    }
    sketch.constraints[constraint.id] = castDraft(constraint);
  });
}

/** Deletes a geometric constraint from a sketch. */
export function deleteSketchConstraintCommand(sketchId: NodeId, constraintId: NodeId): Command {
  return createCommand('sketch.deleteConstraint', 'Delete constraint', (draft) => {
    const sketch = requireSketchDraft(draft, sketchId);
    if (!sketch.constraints[constraintId]) {
      throw new Error(`Constraint "${constraintId}" does not exist in sketch "${sketchId}".`);
    }
    Reflect.deleteProperty(sketch.constraints, constraintId);
  });
}

/** Updates a sketch circle's diameter in millimetres. */
export function updateSketchCircleCommand(
  sketchId: NodeId,
  circleId: NodeId,
  diameterMm: number,
): Command {
  return createCommand('sketch.updateCircle', 'Update circle diameter', (draft) => {
    const sketch = requireSketchDraft(draft, sketchId);
    const entity = sketch.entities[circleId];
    if (entity?.kind !== 'circle') {
      throw new Error(`Sketch circle "${circleId}" does not exist in sketch "${sketchId}".`);
    }
    entity.diameterMm = diameterMm;
  });
}

/** Adds a dimension record to a sketch. */
export function addSketchDimensionCommand(sketchId: NodeId, dimension: SketchDimension): Command {
  return createCommand('sketch.addDimension', `Add ${dimension.kind} dimension`, (draft) => {
    const sketch = requireSketchDraft(draft, sketchId);
    if (sketch.dimensions[dimension.id]) {
      throw new Error(`Dimension "${dimension.id}" already exists in sketch "${sketchId}".`);
    }
    sketch.dimensions[dimension.id] = castDraft(dimension);
  });
}

/** Updates fields on an existing sketch dimension (value, lock state, reference, label offset). */
export function updateSketchDimensionCommand(
  sketchId: NodeId,
  dimensionId: NodeId,
  patch: SketchDimensionPatch,
): Command {
  return createCommand('sketch.updateDimension', 'Update dimension', (draft) => {
    const sketch = requireSketchDraft(draft, sketchId);
    const dim = sketch.dimensions[dimensionId];
    if (!dim) {
      throw new Error(`Dimension "${dimensionId}" does not exist in sketch "${sketchId}".`);
    }
    if (patch.value !== undefined) {
      dim.value = patch.value;
    }
    if (patch.locked !== undefined) {
      dim.locked = patch.locked;
    }
    if (patch.reference !== undefined) {
      dim.reference = patch.reference;
    }
    if (patch.labelOffsetMm !== undefined) {
      dim.labelOffsetMm = castDraft(patch.labelOffsetMm);
    }
  });
}

/** Removes a dimension record from a sketch. */
export function removeSketchDimensionCommand(sketchId: NodeId, dimensionId: NodeId): Command {
  return createCommand('sketch.removeDimension', 'Remove dimension', (draft) => {
    const sketch = requireSketchDraft(draft, sketchId);
    if (!sketch.dimensions[dimensionId]) {
      throw new Error(`Dimension "${dimensionId}" does not exist in sketch "${sketchId}".`);
    }
    Reflect.deleteProperty(sketch.dimensions, dimensionId);
  });
}

function rewirePointReferencesInEntities(
  sketch: Draft<SketchNode>,
  sourcePointId: NodeId,
  targetPointId: NodeId,
): Set<NodeId> {
  const removedEntityIds = new Set<NodeId>();
  for (const [id, entity] of Object.entries(sketch.entities)) {
    if (entity.kind === 'line') {
      if (entity.startPointId === sourcePointId) {
        entity.startPointId = targetPointId;
      }
      if (entity.endPointId === sourcePointId) {
        entity.endPointId = targetPointId;
      }
      if (entity.startPointId === entity.endPointId) {
        removedEntityIds.add(id);
        Reflect.deleteProperty(sketch.entities, id);
      }
    } else if (entity.kind === 'circle') {
      if (entity.centerPointId === sourcePointId) {
        entity.centerPointId = targetPointId;
      }
    } else if (entity.kind === 'arc') {
      if (entity.startPointId === sourcePointId) {
        entity.startPointId = targetPointId;
      }
      if (entity.endPointId === sourcePointId) {
        entity.endPointId = targetPointId;
      }
      if (entity.midPointId === sourcePointId) {
        entity.midPointId = targetPointId;
      }
    } else if (entity.kind === 'ellipse') {
      if (entity.centerPointId === sourcePointId) {
        entity.centerPointId = targetPointId;
      }
    } else if (entity.kind === 'spline') {
      entity.controlPointIds = entity.controlPointIds.map((ptId) =>
        ptId === sourcePointId ? targetPointId : ptId,
      );
    }
  }
  return removedEntityIds;
}

function rewirePointReferencesInRecords(
  records: Record<string, { entityIds: NodeId[] }>,
  sourcePointId: NodeId,
  targetPointId: NodeId,
  removedEntityIds: ReadonlySet<NodeId>,
): void {
  for (const [id, record] of Object.entries(records)) {
    if (record.entityIds.some((eid) => removedEntityIds.has(eid))) {
      Reflect.deleteProperty(records, id);
      continue;
    }
    const origLength = record.entityIds.length;
    const nextIds = record.entityIds.map((eid) => (eid === sourcePointId ? targetPointId : eid));
    if (origLength >= 2 && new Set(nextIds).size <= 1) {
      Reflect.deleteProperty(records, id);
      continue;
    }
    record.entityIds = nextIds;
  }
}

/** Merges sourcePointId into targetPointId, rewiring entities/dimensions/constraints. */
export function mergeSketchPointsCommand(
  sketchId: NodeId,
  sourcePointId: NodeId,
  targetPointId: NodeId,
): Command {
  return createCommand('sketch.mergePoints', 'Merge sketch nodes', (draft) => {
    if (sourcePointId === targetPointId) {
      throw new Error('Cannot merge a sketch point into itself.');
    }
    const sketch = requireSketchDraft(draft, sketchId);
    const source = sketch.entities[sourcePointId];
    const target = sketch.entities[targetPointId];
    if (source?.kind !== 'point' || target?.kind !== 'point') {
      throw new Error(
        `Both "${sourcePointId}" and "${targetPointId}" must exist as sketch points.`,
      );
    }
    if (source.reference === true) {
      return;
    }
    const removedEntityIds = rewirePointReferencesInEntities(sketch, sourcePointId, targetPointId);
    rewirePointReferencesInRecords(
      sketch.dimensions,
      sourcePointId,
      targetPointId,
      removedEntityIds,
    );
    rewirePointReferencesInRecords(
      sketch.constraints,
      sourcePointId,
      targetPointId,
      removedEntityIds,
    );
    Reflect.deleteProperty(sketch.entities, sourcePointId);
  });
}

/** Sets or clears the construction flag on one sketch entity. Undo restores the previous flag. */
export function setEntityConstructionCommand(
  sketchId: NodeId,
  entityId: NodeId,
  construction: boolean,
): Command {
  return createCommand('sketch.setConstruction', 'Toggle construction', (draft) => {
    const sketch = requireSketchDraft(draft, sketchId);
    const entity = sketch.entities[entityId];
    if (!entity) {
      throw new Error(`Sketch entity "${entityId}" does not exist.`);
    }
    if (entity.reference === true) {
      return;
    }
    entity.construction = construction;
  });
}

function referencesMatchExisting(
  sketch: Draft<SketchNode>,
  points: readonly SketchPointEntity[],
  lines: readonly SketchLineEntity[],
): boolean {
  const nextIds = new Set<NodeId>([...points.map((p) => p.id), ...lines.map((l) => l.id)]);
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
  return true;
}

/** Updates a sketch's locked face-outline reference points and lines in place. */
export function syncSketchReferencesCommand(
  sketchId: NodeId,
  points: readonly SketchPointEntity[],
  lines: readonly SketchLineEntity[],
): Command {
  return createCommand('sketch.syncReferences', 'Update face references', (draft) => {
    const sketch = requireSketchDraft(draft, sketchId);
    if (referencesMatchExisting(sketch, points, lines)) return;
    const nextIds = new Set<NodeId>([...points.map((p) => p.id), ...lines.map((l) => l.id)]);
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
