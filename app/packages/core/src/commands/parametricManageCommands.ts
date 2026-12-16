import type { NodeId } from '../document/ids';
import type { ParametricObjectInstance } from '../document/parametricTypes';
import type { ComponentNode, ProjectDocument } from '../document/types';
import { createCommand } from './createCommand';
import { castDraft, type Draft } from './immer';
import type { Command } from './types';

/** Removes all owned planes, sketches, features, and generated bodies of an instance. */
export function removeOwnedArtifacts(
  draft: Draft<ProjectDocument>,
  component: Draft<ComponentNode>,
  prev: ParametricObjectInstance,
): number {
  const featSet = new Set(prev.ownedFeatureIds);
  const firstIdx = component.features.findIndex((f) => featSet.has(f.id));
  component.features = component.features.filter((f) => !featSet.has(f.id));
  const nodeDrop = new Set<NodeId>([...prev.ownedPlaneIds, ...prev.ownedSketchIds]);
  for (const childId of component.childIds) {
    const n = draft.nodes[childId];
    if (n?.kind === 'body' && n.sourceFeatureId && featSet.has(n.sourceFeatureId)) {
      nodeDrop.add(childId);
    }
  }
  component.childIds = component.childIds.filter((id) => !nodeDrop.has(id));
  for (const id of nodeDrop) {
    Reflect.deleteProperty(draft.nodes, id);
  }
  if (draft.activeSketchId && nodeDrop.has(draft.activeSketchId)) {
    draft.activeSketchId = null;
  }
  return firstIdx;
}

/** Renames a parametric addon instance record. */
export function renameParametricObjectCommand(instanceId: NodeId, name: string): Command {
  const trimmed = name.trim();
  return createCommand('parametric.rename', `Rename to ${trimmed}`, (draft) => {
    if (trimmed.length === 0) {
      throw new Error('Parametric object name cannot be empty.');
    }
    const list = draft.parametricObjects ?? [];
    const idx = list.findIndex((item) => item.id === instanceId);
    if (idx < 0) return;
    const current = list[idx];
    if (!current || current.name === trimmed) return;
    const nextList = [...list];
    nextList[idx] = castDraft({ ...current, name: trimmed });
    draft.parametricObjects = castDraft(nextList);
  });
}

/** Removes a parametric addon instance record (and optionally its generated geometry). */
export function removeParametricObjectCommand(
  instanceId: NodeId,
  deleteGeometry: boolean,
): Command {
  return createCommand('parametric.remove', 'Remove parametric object', (draft) => {
    const list = draft.parametricObjects ?? [];
    const target = list.find((item) => item.id === instanceId);
    if (!target) return;
    if (deleteGeometry) {
      const comp = draft.nodes[target.componentId];
      if (comp?.kind === 'component') {
        removeOwnedArtifacts(draft, comp, target);
      }
    }
    draft.parametricObjects = castDraft(list.filter((item) => item.id !== instanceId));
  });
}
