import type { NodeId } from '../document/ids';
import type {
  ComponentNode,
  CutFeature,
  ExtrudeFeature,
  Feature,
  MoveFeature,
  ProjectDocument,
  RollbackTarget,
} from '../document/types';
import { createCommand } from './createCommand';
import { castDraft, type Draft } from './immer';
import type { Command } from './types';

function requireComponent(
  draft: Draft<ProjectDocument>,
  componentId: NodeId,
): Draft<ComponentNode> {
  const node = draft.nodes[componentId];
  if (node?.kind !== 'component') {
    throw new Error(`Node "${componentId}" is not a component.`);
  }
  return node;
}

function featureIndex(component: Draft<ComponentNode>, featureId: NodeId): number {
  const index = component.features.findIndex((feature) => feature.id === featureId);
  if (index === -1) {
    throw new Error(`Feature "${featureId}" is not in the component.`);
  }
  return index;
}

/** Appends a feature to a component's timeline. */
export function addFeatureCommand(componentId: NodeId, feature: Feature): Command {
  return createCommand('feature.add', `Add ${feature.name}`, (draft) => {
    const component = requireComponent(draft, componentId);
    if (component.features.some((existing) => existing.id === feature.id)) {
      throw new Error(`Feature "${feature.id}" already exists.`);
    }
    component.features.push(castDraft(feature));
  });
}

export type FeatureUpdatePatch =
  | Partial<Omit<ExtrudeFeature, 'id' | 'kind'>>
  | Partial<Omit<CutFeature, 'id' | 'kind'>>
  | Partial<Omit<MoveFeature, 'id' | 'kind'>>;

/** Replaces parameters of an existing timeline feature, keeping its id and kind. */
export function updateFeatureCommand(
  componentId: NodeId,
  featureId: NodeId,
  patch: FeatureUpdatePatch,
): Command {
  return createCommand('feature.update', 'Update feature', (draft) => {
    const component = requireComponent(draft, componentId);
    const index = featureIndex(component, featureId);
    const current = component.features[index];
    if (!current) {
      throw new Error(`Feature "${featureId}" is missing.`);
    }
    if (current.kind === 'cut') {
      const cutPatch = patch as Partial<Omit<CutFeature, 'id' | 'kind'>>;
      const targets = cutPatch.targetBodyIds ?? current.targetBodyIds;
      component.features[index] = {
        ...current,
        ...cutPatch,
        id: current.id,
        kind: 'cut',
        targetBodyIds: [...targets],
      };
      return;
    }
    if (current.kind === 'move') {
      const movePatch = patch as Partial<Omit<MoveFeature, 'id' | 'kind'>>;
      const targets = movePatch.targetBodyIds ?? current.targetBodyIds;
      component.features[index] = {
        ...current,
        ...movePatch,
        id: current.id,
        kind: 'move',
        targetBodyIds: [...targets],
      };
      return;
    }
    const extPatch = patch as Partial<Omit<ExtrudeFeature, 'id' | 'kind'>>;
    component.features[index] = { ...current, ...extPatch, id: current.id, kind: 'extrude' };
  });
}

/** Removes a feature from a component timeline. */
export function removeFeatureCommand(componentId: NodeId, featureId: NodeId): Command {
  return createCommand('feature.remove', 'Remove feature', (draft) => {
    const component = requireComponent(draft, componentId);
    const index = featureIndex(component, featureId);
    component.features.splice(index, 1);
  });
}

/** Marks a feature suppressed or active for rebuild. */
export function suppressFeatureCommand(
  componentId: NodeId,
  featureId: NodeId,
  suppressed: boolean,
): Command {
  const label = suppressed ? 'Suppress feature' : 'Unsuppress feature';
  return createCommand('feature.suppress', label, (draft) => {
    const component = requireComponent(draft, componentId);
    const index = featureIndex(component, featureId);
    const current = component.features[index];
    if (!current) {
      throw new Error(`Feature "${featureId}" is missing.`);
    }
    component.features[index] = { ...current, suppressed };
  });
}

/** Moves a feature to a new index in the component timeline. */
export function reorderFeatureCommand(
  componentId: NodeId,
  featureId: NodeId,
  toIndex: number,
): Command {
  return createCommand('feature.reorder', 'Reorder feature', (draft) => {
    const component = requireComponent(draft, componentId);
    const fromIndex = featureIndex(component, featureId);
    const [moved] = component.features.splice(fromIndex, 1);
    if (!moved) {
      throw new Error(`Feature "${featureId}" is missing.`);
    }
    const clamped = Math.max(0, Math.min(toIndex, component.features.length));
    component.features.splice(clamped, 0, moved);
  });
}

/** Sets the component rollback marker used by rebuild. */
export function setRollbackCommand(componentId: NodeId, rollback: RollbackTarget): Command {
  return createCommand('feature.rollback', 'Set rollback', (draft) => {
    const component = requireComponent(draft, componentId);
    component.rollback = rollback;
  });
}
