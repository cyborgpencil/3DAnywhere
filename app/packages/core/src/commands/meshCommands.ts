import type { Command } from './types';
import { createCommand } from './createCommand';
import { addNodeCommand, removeNodeCommand } from './treeCommands';
import type { NodeId } from '../document/ids';
import type { MeshRef } from '../document/meshTypes';
import type { BodyNode } from '../document/types';

/** Adds a mesh body (a `BodyNode` with `geometry: 'mesh'`) in one undoable command. */
export function addMeshBodyCommand(node: BodyNode): Command {
  return addNodeCommand(node);
}

/**
 * Points a mesh body at another immutable version of its payload. Mesh edits are destructive,
 * undo-only operations: undo restores the previous `MeshRef`, and the heavy arrays never enter patches.
 */
export function setMeshRefCommand(bodyId: NodeId, meshRef: MeshRef, label = 'Edit mesh'): Command {
  return createCommand('mesh.setRef', label, (draft) => {
    const node = draft.nodes[bodyId];
    if (node?.kind !== 'body' || node.geometry !== 'mesh') return;
    node.meshRef = meshRef;
  });
}

/** Removes a mesh body from its parent container. */
export function removeMeshBodyCommand(bodyId: NodeId): Command {
  return removeNodeCommand(bodyId);
}
