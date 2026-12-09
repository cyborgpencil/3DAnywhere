import type { IdGenerator, NodeId } from '../document/ids';
import { getSketchNode } from '../document/factory';
import type {
  BodyNode,
  Feature,
  GeometryFeature,
  ProjectDocument,
  SketchEntity,
  SketchNode,
  Vec2Mm,
} from '../document/types';
import { addFeatureCommand, removeFeatureCommand } from './featureCommands';
import {
  addSketchEntityCommand,
  createSketchCommand,
  deleteSketchConstraintCommand,
  removeSketchDimensionCommand,
  removeSketchEntityCommand,
} from './sketchCommands';
import { addNodeCommand, removeNodeCommand } from './treeCommands';
import type { Command } from './types';

export const PASTE_OFFSET_MM = 10;

function pointIdsOf(entity: SketchEntity): readonly NodeId[] {
  if (entity.kind === 'line') return [entity.startPointId, entity.endPointId];
  if (entity.kind === 'circle') return [entity.centerPointId];
  if (entity.kind === 'ellipse') return [entity.centerPointId];
  if (entity.kind === 'arc') return [entity.startPointId, entity.endPointId, entity.midPointId];
  if (entity.kind === 'spline') return entity.controlPointIds;
  return [];
}

function closureIds(sketch: SketchNode, ids: readonly NodeId[]): NodeId[] {
  const set = new Set<NodeId>();
  for (const id of ids) {
    if (sketch.entities[id]) set.add(id);
  }
  for (const id of [...set]) {
    const entity = sketch.entities[id];
    if (!entity) continue;
    for (const pointId of pointIdsOf(entity)) {
      if (sketch.entities[pointId]) set.add(pointId);
    }
  }
  const points: NodeId[] = [];
  const curves: NodeId[] = [];
  for (const id of set) {
    if (sketch.entities[id]?.kind === 'point') points.push(id);
    else curves.push(id);
  }
  return [...points, ...curves];
}

function remapId(id: NodeId, idMap: ReadonlyMap<NodeId, NodeId>): NodeId {
  return idMap.get(id) ?? id;
}

function offsetEntity(
  entity: SketchEntity,
  idMap: ReadonlyMap<NodeId, NodeId>,
  offset: Vec2Mm,
): SketchEntity {
  const id = remapId(entity.id, idMap);
  if (entity.kind === 'point') {
    return { ...entity, id, xMm: entity.xMm + offset.x, yMm: entity.yMm + offset.y };
  }
  if (entity.kind === 'line') {
    return {
      ...entity,
      id,
      startPointId: remapId(entity.startPointId, idMap),
      endPointId: remapId(entity.endPointId, idMap),
    };
  }
  if (entity.kind === 'circle') {
    return { ...entity, id, centerPointId: remapId(entity.centerPointId, idMap) };
  }
  if (entity.kind === 'ellipse') {
    return { ...entity, id, centerPointId: remapId(entity.centerPointId, idMap) };
  }
  if (entity.kind === 'arc') {
    return {
      ...entity,
      id,
      startPointId: remapId(entity.startPointId, idMap),
      endPointId: remapId(entity.endPointId, idMap),
      midPointId: remapId(entity.midPointId, idMap),
    };
  }
  return {
    ...entity,
    id,
    controlPointIds: entity.controlPointIds.map((pointId) => remapId(pointId, idMap)),
  };
}

export type ClonedEntities = {
  readonly commands: readonly Command[];
  readonly newIds: readonly NodeId[];
  readonly idMap?: ReadonlyMap<NodeId, NodeId>;
};

/** Copies sketch entities (and the points they use) by a sketch-plane offset. */
export function buildCloneSketchEntitiesCommands(
  doc: ProjectDocument,
  sourceSketchId: NodeId,
  entityIds: readonly NodeId[],
  nextId: IdGenerator,
  offset: Vec2Mm,
  targetSketchId: NodeId = sourceSketchId,
): ClonedEntities {
  const sketch = getSketchNode(doc, sourceSketchId);
  if (!sketch) return { commands: [], newIds: [] };
  const cloneableIds = entityIds.filter((id) => sketch.entities[id]?.reference !== true);
  if (cloneableIds.length === 0) return { commands: [], newIds: [] };
  const ordered = closureIds(sketch, cloneableIds);
  const idMap = new Map<NodeId, NodeId>();
  for (const id of ordered) idMap.set(id, nextId());
  const commands: Command[] = [];
  const newIds: NodeId[] = [];
  for (const id of ordered) {
    const entity = sketch.entities[id];
    if (!entity) continue;
    const cloned = offsetEntity(entity, idMap, offset);
    commands.push(addSketchEntityCommand(targetSketchId, cloned));
    newIds.push(cloned.id);
  }
  return { commands, newIds, idMap };
}

function expandDeleteIds(sketch: SketchNode, entityIds: readonly NodeId[]): Set<NodeId> {
  const protectedPoints = new Set<NodeId>();
  for (const entity of Object.values(sketch.entities)) {
    if (entity.reference !== true) continue;
    for (const pointId of pointIdsOf(entity)) protectedPoints.add(pointId);
  }
  const remove = new Set<NodeId>();
  for (const id of entityIds) {
    const entity = sketch.entities[id];
    if (entity && entity.reference !== true && !protectedPoints.has(id)) remove.add(id);
  }
  for (const entity of Object.values(sketch.entities)) {
    if (
      entity.reference !== true &&
      pointIdsOf(entity).some((id) => sketch.entities[id]?.kind === 'point' && remove.has(id))
    ) {
      remove.add(entity.id);
    }
  }
  return remove;
}

/** Removes sketch entities, incident curves of deleted points, and referencing dims/constraints. */
export function buildDeleteSketchEntitiesCommands(
  doc: ProjectDocument,
  sketchId: NodeId,
  entityIds: readonly NodeId[],
): Command[] {
  const sketch = getSketchNode(doc, sketchId);
  if (!sketch) return [];
  const remove = expandDeleteIds(sketch, entityIds);
  const commands: Command[] = [];
  for (const dim of Object.values(sketch.dimensions)) {
    if (dim.entityIds.some((id) => remove.has(id))) {
      commands.push(removeSketchDimensionCommand(sketchId, dim.id));
    }
  }
  for (const constraint of Object.values(sketch.constraints)) {
    if (constraint.entityIds.some((id) => remove.has(id))) {
      commands.push(deleteSketchConstraintCommand(sketchId, constraint.id));
    }
  }
  for (const id of remove) commands.push(removeSketchEntityCommand(sketchId, id));
  return commands;
}

/** Body node created by a feature, matched on sourceFeatureId. */
export function findBodyForFeature(doc: ProjectDocument, featureId: NodeId): BodyNode | undefined {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body' && node.sourceFeatureId === featureId) return node;
  }
  return undefined;
}

function clonedFeature(
  feature: GeometryFeature,
  id: NodeId,
  sketchId: NodeId,
  idMap: ReadonlyMap<NodeId, NodeId>,
): Feature {
  const name = `${feature.name} copy`;
  if (feature.kind === 'cut') {
    return { ...feature, id, name, sketchId, targetBodyIds: [...feature.targetBodyIds] };
  }
  if (feature.kind === 'revolve') {
    return {
      ...feature,
      id,
      name,
      sketchId,
      axis:
        feature.axis.kind === 'line'
          ? { kind: 'line', entityId: remapId(feature.axis.entityId, idMap) }
          : feature.axis,
      ...(feature.targetBodyIds !== undefined ? { targetBodyIds: [...feature.targetBodyIds] } : {}),
    };
  }
  return { ...feature, id, name, sketchId };
}

/** New sketch with translated geometry, plus a cloned feature and body. */
export function buildDuplicateBodyCommands(
  doc: ProjectDocument,
  featureId: NodeId,
  nextId: IdGenerator,
  offset: Vec2Mm,
): Command[] {
  const component = doc.nodes[doc.activeComponentId];
  if (component?.kind !== 'component') return [];
  const feature = component.features.find((item) => item.id === featureId);
  // Move, Boolean, Split, Hole, Fillet, and Linear pattern have no sketch of their own; duplicating them is out of scope.
  if (
    !feature ||
    feature.kind === 'move' ||
    feature.kind === 'boolean' ||
    feature.kind === 'split' ||
    feature.kind === 'hole' ||
    feature.kind === 'fillet' ||
    feature.kind === 'linear-pattern' ||
    feature.kind === 'shell' ||
    feature.kind === 'draft' ||
    feature.kind === 'sweep' ||
    feature.kind === 'loft' ||
    feature.kind === 'circular-pattern' ||
    feature.kind === 'mirror-body' ||
    feature.kind === 'direct-edit' ||
    feature.kind === 'bridge'
  )
    return [];
  const sketch = getSketchNode(doc, feature.sketchId);
  if (!sketch) return [];
  const sketchId = nextId();
  const nextFeatureId = nextId();
  const bodyId = nextId();
  const copy = buildCloneSketchEntitiesCommands(
    doc,
    sketch.id,
    Object.keys(sketch.entities),
    nextId,
    offset,
    sketchId,
  );
  const nextFeature = clonedFeature(feature, nextFeatureId, sketchId, copy.idMap ?? new Map());
  const body: BodyNode = {
    id: bodyId,
    kind: 'body',
    name: nextFeature.name,
    parentId: doc.activeComponentId,
    visible: true,
    locked: false,
    sourceFeatureId: nextFeatureId,
  };
  return [
    createSketchCommand({
      id: sketchId,
      name: `${sketch.name} copy`,
      parentId: sketch.parentId ?? doc.activeComponentId,
      planeId: sketch.planeId,
      activate: false,
    }),
    ...copy.commands,
    addFeatureCommand(doc.activeComponentId, nextFeature),
    addNodeCommand(body),
  ];
}

/** Removes the feature and the body node it owns. */
export function buildDeleteBodyCommands(doc: ProjectDocument, featureId: NodeId): Command[] {
  const commands: Command[] = [];
  const component = doc.nodes[doc.activeComponentId];
  if (component?.kind === 'component' && component.features.some((item) => item.id === featureId)) {
    commands.push(removeFeatureCommand(doc.activeComponentId, featureId));
  }
  const body = findBodyForFeature(doc, featureId);
  if (body) commands.push(removeNodeCommand(body.id));
  return commands;
}
