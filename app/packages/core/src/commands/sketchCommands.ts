import type { NodeId } from '../document/ids';
import type {
  ProjectDocument,
  SketchConstraint,
  SketchEntity,
  SketchNode,
} from '../document/types';
import { createCommand } from './createCommand';
import { castDraft, type Draft } from './immer';
import type { Command } from './types';

function requireSketchDraft(draft: Draft<ProjectDocument>, sketchId: NodeId): Draft<SketchNode> {
  const node = draft.nodes[sketchId];
  if (node?.kind !== 'sketch') {
    throw new Error(`Sketch "${sketchId}" does not exist.`);
  }
  return node;
}

/** Adds a geometry entity to a sketch. */
export function addSketchEntityCommand(sketchId: NodeId, entity: SketchEntity): Command {
  return createCommand('sketch.addEntity', `Add ${entity.kind}`, (draft) => {
    const sketch = requireSketchDraft(draft, sketchId);
    if (sketch.entities[entity.id]) {
      throw new Error(`Entity "${entity.id}" already exists in sketch "${sketchId}".`);
    }
    sketch.entities[entity.id] = castDraft(entity);
  });
}

/** Updates a sketch point's coordinates in millimetres. */
export function updateSketchPointCommand(
  sketchId: NodeId,
  pointId: NodeId,
  xMm: number,
  yMm: number,
): Command {
  return createCommand('sketch.movePoint', 'Move sketch point', (draft) => {
    const sketch = requireSketchDraft(draft, sketchId);
    const entity = sketch.entities[pointId];
    if (entity?.kind !== 'point') {
      throw new Error(`Sketch point "${pointId}" does not exist in sketch "${sketchId}".`);
    }
    entity.xMm = xMm;
    entity.yMm = yMm;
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
