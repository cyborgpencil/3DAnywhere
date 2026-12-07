import type { IdGenerator, NodeId } from '../document/ids';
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
    throw new Error(`Node "${sketchId}" is not a sketch.`);
  }
  return node;
}

/** Atomic diff applied to a sketch by a single Trim / Extend step. */
export type SketchTrimPatch = {
  readonly addEntities?: readonly SketchEntity[] | undefined;
  readonly addConstraints?: readonly SketchConstraint[] | undefined;
  readonly updatePoints?:
    readonly { readonly id: NodeId; readonly xMm: number; readonly yMm: number }[] | undefined;
  readonly replaceLines?:
    | readonly {
        readonly id: NodeId;
        readonly startPointId: NodeId;
        readonly endPointId: NodeId;
      }[]
    | undefined;
  readonly replaceArcs?:
    | readonly {
        readonly id: NodeId;
        readonly startPointId: NodeId;
        readonly endPointId: NodeId;
        readonly midPointId: NodeId;
      }[]
    | undefined;
  readonly removeEntityIds?: readonly NodeId[] | undefined;
  readonly removeConstraintIds?: readonly NodeId[] | undefined;
  readonly removeDimensionIds?: readonly NodeId[] | undefined;
};

export type SketchTrimIdFactory = IdGenerator;

/** Applies a single atomic Trim / Extend patch to a sketch as one undo step. */
export function applySketchTrimCommand(
  sketchId: NodeId,
  patch: SketchTrimPatch,
  label = 'Trim',
): Command {
  return createCommand('sketch.trim', label, (draft) => {
    const sketch = requireSketchDraft(draft, sketchId);
    for (const entity of patch.addEntities ?? []) {
      if (sketch.entities[entity.id]) {
        throw new Error(`Entity "${entity.id}" already exists in sketch "${sketchId}".`);
      }
      sketch.entities[entity.id] = castDraft(entity);
    }
    for (const ptPatch of patch.updatePoints ?? []) {
      const pt = sketch.entities[ptPatch.id];
      if (pt?.kind !== 'point') {
        throw new Error(`Point "${ptPatch.id}" does not exist in sketch "${sketchId}".`);
      }
      pt.xMm = ptPatch.xMm;
      pt.yMm = ptPatch.yMm;
    }
    for (const linePatch of patch.replaceLines ?? []) {
      const ln = sketch.entities[linePatch.id];
      if (ln?.kind !== 'line') {
        throw new Error(`Line "${linePatch.id}" does not exist in sketch "${sketchId}".`);
      }
      ln.startPointId = linePatch.startPointId;
      ln.endPointId = linePatch.endPointId;
    }
    for (const arcPatch of patch.replaceArcs ?? []) {
      const arc = sketch.entities[arcPatch.id];
      if (arc?.kind !== 'arc') {
        throw new Error(`Arc "${arcPatch.id}" does not exist in sketch "${sketchId}".`);
      }
      arc.startPointId = arcPatch.startPointId;
      arc.endPointId = arcPatch.endPointId;
      arc.midPointId = arcPatch.midPointId;
    }
    for (const dimId of patch.removeDimensionIds ?? []) {
      if (sketch.dimensions[dimId]) {
        Reflect.deleteProperty(sketch.dimensions, dimId);
      }
    }
    for (const conId of patch.removeConstraintIds ?? []) {
      if (sketch.constraints[conId]) {
        Reflect.deleteProperty(sketch.constraints, conId);
      }
    }
    for (const entityId of patch.removeEntityIds ?? []) {
      if (sketch.entities[entityId]) {
        Reflect.deleteProperty(sketch.entities, entityId);
      }
    }
    for (const constraint of patch.addConstraints ?? []) {
      if (sketch.constraints[constraint.id]) {
        throw new Error(`Constraint "${constraint.id}" already exists in sketch "${sketchId}".`);
      }
      sketch.constraints[constraint.id] = castDraft(constraint);
    }
  });
}
