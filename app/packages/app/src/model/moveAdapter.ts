/**
 * PLACEHOLDER ADAPTER for branch feat/desktop-move (DE-21 parallel split).
 *
 * Replace this file's implementation with the shared move command module once
 * feat/desktop-move lands (handling sketches, solids, and other objects).
 * Kept minimal for solids only so the 3D Move gizmo commits an undoable Move
 * feature onto the active component timeline.
 */
import {
  addFeatureCommand,
  type DocumentStore,
  type IdGenerator,
  type MoveFeature,
  type NodeId,
  type ProjectDocument,
  type Vec3Mm,
} from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';

export type MoveSelection = {
  readonly solids: readonly ModelSelectionRef[];
  readonly solidMeshes: readonly WorldSolidMesh[];
  readonly store: DocumentStore;
  readonly nextId: IdGenerator;
};

function nextMoveFeatureName(doc: ProjectDocument): string {
  const component = doc.nodes[doc.activeComponentId];
  const count =
    component?.kind === 'component'
      ? component.features.filter((feature) => feature.kind === 'move').length + 1
      : 1;
  return `Move ${String(count)}`;
}

function resolveSolidTargetIds(
  selected: readonly ModelSelectionRef[],
  meshes: readonly WorldSolidMesh[],
): NodeId[] {
  const ids = new Set<NodeId>();
  for (const item of selected) {
    const solid = meshes.find((mesh) => mesh.handleId === item.handleId);
    if (solid?.featureId) {
      ids.add(solid.featureId);
    } else if (solid) {
      ids.add(solid.handleId);
    }
  }
  return [...ids];
}

/**
 * Placeholder `applyMoveDelta(selection, delta)` for solids only.
 * Commits one undoable `MoveFeature` onto the active component's timeline.
 */
export function applyMoveDelta(selection: MoveSelection, delta: Vec3Mm): boolean {
  if (Math.hypot(delta.x, delta.y, delta.z) < 1e-6) {
    return false;
  }
  const targetBodyIds = resolveSolidTargetIds(selection.solids, selection.solidMeshes);
  if (targetBodyIds.length === 0) {
    return false;
  }
  const doc = selection.store.getDocument();
  const feature: MoveFeature = {
    id: selection.nextId(),
    name: nextMoveFeatureName(doc),
    suppressed: false,
    kind: 'move',
    targetBodyIds,
    deltaMm: { x: delta.x, y: delta.y, z: delta.z },
  };
  return selection.store.dispatch(addFeatureCommand(doc.activeComponentId, feature));
}
