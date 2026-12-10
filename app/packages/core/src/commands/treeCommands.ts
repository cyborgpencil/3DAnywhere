import type { NodeId } from '../document/ids';
import { isContainerNode } from '../document/factory';
import type {
  AxisNode,
  ConstructionAxisSource,
  ConstructionPointSource,
  ContainerNode,
  DocumentNode,
  PlaneNode,
  PlaneSource,
  PointNode,
  ProjectDocument,
  Vec3,
  Vec3Mm,
} from '../document/types';
import { DEFAULT_PRECISION_BY_UNIT, type DisplayUnit } from '../units/units';
import { createCommand } from './createCommand';
import { castDraft, type Draft } from './immer';
import type { Command } from './types';

function collectSubtreeIds(
  nodes: Readonly<Record<NodeId, Draft<DocumentNode>>>,
  rootId: NodeId,
): Set<NodeId> {
  const result = new Set<NodeId>();
  const stack: NodeId[] = [rootId];
  while (stack.length > 0) {
    const currentId = stack.pop();
    if (currentId === undefined || result.has(currentId)) {
      continue;
    }
    result.add(currentId);
    const node = nodes[currentId];
    if (node && isContainerNode(node)) {
      for (const childId of node.childIds) {
        stack.push(childId);
      }
    }
  }
  return result;
}

function findFallbackComponentId(
  nodes: Readonly<Record<NodeId, Draft<DocumentNode>>>,
  excluded: ReadonlySet<NodeId>,
): NodeId | undefined {
  for (const [id, node] of Object.entries(nodes)) {
    if (!excluded.has(id) && node.kind === 'component') {
      return id;
    }
  }
  return undefined;
}

/** Renames the project document. */
export function renameProjectCommand(name: string): Command {
  return createCommand('project.rename', `Rename project to "${name}"`, (draft) => {
    draft.name = name;
  });
}

/** Updates the project's display unit (storage remains millimetres). */
export function setDisplayUnitCommand(displayUnit: DisplayUnit, precision?: number): Command {
  return createCommand('project.setDisplayUnit', `Set display unit to ${displayUnit}`, (draft) => {
    draft.units.displayUnit = displayUnit;
    draft.units.precision = precision ?? DEFAULT_PRECISION_BY_UNIT[displayUnit];
  });
}

/** Adds a new node under its parent container in the Outliner tree. */
export function addNodeCommand(node: DocumentNode): Command {
  return createCommand('tree.addNode', `Add ${node.name}`, (draft) => {
    if (draft.nodes[node.id]) {
      throw new Error(`Node "${node.id}" already exists.`);
    }
    if (node.parentId === null) {
      throw new Error(`Node "${node.id}" must specify a parentId.`);
    }
    const parent = draft.nodes[node.parentId];
    if (!parent || !isContainerNode(parent)) {
      throw new Error(`Parent "${node.parentId}" is missing or not a container.`);
    }
    draft.nodes[node.id] = castDraft(node);
    parent.childIds.push(node.id);
  });
}

/** Removes a node and its descendants from the document tree. */
export function removeNodeCommand(nodeId: NodeId): Command {
  return createCommand('tree.removeNode', 'Remove node', (draft) => {
    if (nodeId === draft.rootAssemblyId) {
      throw new Error('Cannot remove root assembly.');
    }
    const target = draft.nodes[nodeId];
    if (!target) {
      throw new Error(`Node "${nodeId}" does not exist.`);
    }
    const toDelete = collectSubtreeIds(draft.nodes, nodeId);
    if (toDelete.has(draft.activeComponentId)) {
      const fallbackId = findFallbackComponentId(draft.nodes, toDelete);
      if (fallbackId === undefined) {
        throw new Error('Cannot remove the last component in the project.');
      }
      draft.activeComponentId = fallbackId;
    }
    if (target.parentId !== null) {
      const parent = draft.nodes[target.parentId];
      if (parent && isContainerNode(parent)) {
        parent.childIds = parent.childIds.filter((id) => id !== nodeId);
      }
    }
    for (const id of toDelete) {
      Reflect.deleteProperty(draft.nodes, id);
    }
    if (draft.activeSketchId !== null && toDelete.has(draft.activeSketchId)) {
      draft.activeSketchId = null;
    }
  });
}

/** Renames an existing Outliner node. */
export function renameNodeCommand(nodeId: NodeId, name: string): Command {
  return createCommand('tree.renameNode', `Rename to "${name}"`, (draft) => {
    const node = draft.nodes[nodeId];
    if (!node) {
      throw new Error(`Node "${nodeId}" does not exist.`);
    }
    node.name = name;
  });
}

/** Toggles visibility of an existing Outliner node. */
export function setNodeVisibilityCommand(nodeId: NodeId, visible: boolean): Command {
  return createCommand(
    'tree.setVisibility',
    visible ? 'Show node' : 'Hide node',
    (draft: Draft<ProjectDocument>) => {
      const node = draft.nodes[nodeId];
      if (!node) {
        throw new Error(`Node "${nodeId}" does not exist.`);
      }
      node.visible = visible;
    },
  );
}

/** Toggles lock state of an existing Outliner node. */
export function setNodeLockedCommand(nodeId: NodeId, locked: boolean): Command {
  return createCommand('tree.setLocked', locked ? 'Lock node' : 'Unlock node', (draft) => {
    const node = draft.nodes[nodeId];
    if (!node) {
      throw new Error(`Node "${nodeId}" does not exist.`);
    }
    node.locked = locked;
  });
}

/** Reorders a child node within its parent container's child list. */
export function reorderChildNodeCommand(
  parentId: NodeId,
  childId: NodeId,
  toIndex: number,
): Command {
  return createCommand('tree.reorderChild', 'Reorder node', (draft) => {
    const parent = draft.nodes[parentId];
    if (!parent || !isContainerNode(parent)) {
      throw new Error(`Parent "${parentId}" is missing or not a container.`);
    }
    const fromIndex = parent.childIds.indexOf(childId);
    if (fromIndex === -1) {
      throw new Error(`Child "${childId}" is not under parent "${parentId}".`);
    }
    const clampedIndex = Math.max(0, Math.min(toIndex, parent.childIds.length - 1));
    if (fromIndex === clampedIndex) {
      return;
    }
    const [moved] = parent.childIds.splice(fromIndex, 1);
    if (moved !== undefined) {
      parent.childIds.splice(clampedIndex, 0, moved);
    }
  });
}

/** Sets or clears the currently open sketch in the document. */
export function setActiveSketchCommand(sketchId: NodeId | null): Command {
  return createCommand('tree.setActiveSketch', 'Set active sketch', (draft) => {
    if (sketchId !== null) {
      const node = draft.nodes[sketchId];
      if (node?.kind !== 'sketch') {
        throw new Error(`Node "${sketchId}" is not a sketch.`);
      }
    }
    draft.activeSketchId = sketchId;
  });
}

/** Sets the component that owns the active feature timeline and default new sketches. */
export function setActiveComponentCommand(componentId: NodeId): Command {
  return createCommand('tree.setActiveComponent', 'Set active component', (draft) => {
    const node = draft.nodes[componentId];
    if (node?.kind !== 'component') {
      throw new Error(`Node "${componentId}" is not a component.`);
    }
    draft.activeComponentId = componentId;
  });
}

function assertCanReparent(
  draft: Draft<ProjectDocument>,
  nodeId: NodeId,
  newParentId: NodeId,
): { readonly node: Draft<DocumentNode>; readonly newParent: Draft<ContainerNode> } {
  const node = draft.nodes[nodeId];
  if (!node) {
    throw new Error(`Node "${nodeId}" does not exist.`);
  }
  if (node.parentId === null) {
    throw new Error('Cannot reparent the root assembly.');
  }
  if (node.locked) {
    throw new Error(`Node "${nodeId}" is locked.`);
  }
  if (nodeId === newParentId) {
    throw new Error('A node cannot be parented to itself.');
  }
  const newParent = draft.nodes[newParentId];
  if (!newParent || !isContainerNode(newParent)) {
    throw new Error(`Parent "${newParentId}" is missing or not a container.`);
  }
  if (collectSubtreeIds(draft.nodes, nodeId).has(newParentId)) {
    throw new Error('A node cannot be moved into its own descendant.');
  }
  const kind = node.kind;
  const parentKind = newParent.kind;
  const folderOk = kind === 'folder' && (parentKind !== 'folder' || newParent.role !== 'images');
  const componentOk =
    kind === 'component' && (parentKind === 'assembly' || parentKind === 'component');
  const leafOk =
    (kind === 'body' ||
      kind === 'sketch' ||
      kind === 'plane' ||
      kind === 'axis' ||
      kind === 'point') &&
    (parentKind === 'component' || (parentKind === 'folder' && newParent.role !== 'images'));
  if (!folderOk && !componentOk && !leafOk) {
    throw new Error(`Cannot move a ${kind} under a ${parentKind}.`);
  }
  return { node, newParent };
}

/** Moves a node to a new container parent, optionally at a child index. */
export function reparentNodeCommand(
  nodeId: NodeId,
  newParentId: NodeId,
  toIndex?: number,
): Command {
  return createCommand('tree.reparent', 'Reparent node', (draft) => {
    const { node, newParent } = assertCanReparent(draft, nodeId, newParentId);
    const oldParentId = node.parentId;
    if (oldParentId === null) {
      throw new Error('Cannot reparent the root assembly.');
    }
    const oldParent = draft.nodes[oldParentId];
    if (oldParent && isContainerNode(oldParent)) {
      oldParent.childIds = oldParent.childIds.filter((id) => id !== nodeId);
    }
    node.parentId = newParentId;
    const next = newParent.childIds.filter((id) => id !== nodeId);
    const index = toIndex === undefined ? next.length : Math.max(0, Math.min(toIndex, next.length));
    next.splice(index, 0, nodeId);
    newParent.childIds = next;
  });
}

export type PlaneUpdatePatch = {
  readonly name?: string | undefined;
  readonly originMm?: Vec3Mm | undefined;
  readonly normal?: Vec3 | undefined;
  readonly xAxis?: Vec3 | undefined;
  readonly source?: PlaneSource | undefined;
  readonly fixedPlacement?: boolean | undefined;
};

/** Updates an existing construction plane's pose, source, or warning state in one undo step. */
export function updatePlaneCommand(planeId: NodeId, patch: PlaneUpdatePatch): Command {
  return createCommand('tree.updatePlane', 'Update plane', (draft) => {
    const node = draft.nodes[planeId];
    if (node?.kind !== 'plane') {
      throw new Error(`Plane "${planeId}" does not exist.`);
    }
    if (patch.name !== undefined) node.name = patch.name;
    if (patch.originMm !== undefined) node.originMm = { ...patch.originMm };
    if (patch.normal !== undefined) node.normal = { ...patch.normal };
    if (patch.xAxis !== undefined) node.xAxis = { ...patch.xAxis };
    if (patch.source !== undefined) node.source = castDraft(patch.source);
    if (patch.fixedPlacement !== undefined) node.fixedPlacement = patch.fixedPlacement;
  });
}

/** Adds a construction plane under a parent container. */
export function addPlaneCommand(node: PlaneNode): Command {
  return addNodeCommand(node);
}

export type AxisUpdatePatch = {
  readonly name?: string | undefined;
  readonly originMm?: Vec3Mm | undefined;
  readonly direction?: Vec3 | undefined;
  readonly source?: ConstructionAxisSource | undefined;
};

/** Updates an existing construction axis's origin, direction, or source in one undo step. */
export function updateAxisCommand(axisId: NodeId, patch: AxisUpdatePatch): Command {
  return createCommand('tree.updateAxis', 'Update axis', (draft) => {
    const node = draft.nodes[axisId];
    if (node?.kind !== 'axis') {
      throw new Error(`Axis "${axisId}" does not exist.`);
    }
    if (patch.name !== undefined) node.name = patch.name;
    if (patch.originMm !== undefined) node.originMm = { ...patch.originMm };
    if (patch.direction !== undefined) node.direction = { ...patch.direction };
    if (patch.source !== undefined) node.source = castDraft(patch.source);
  });
}

export type PointUpdatePatch = {
  readonly name?: string | undefined;
  readonly positionMm?: Vec3Mm | undefined;
  readonly source?: ConstructionPointSource | undefined;
};

/** Updates an existing construction point's coordinates or source in one undo step. */
export function updatePointCommand(pointId: NodeId, patch: PointUpdatePatch): Command {
  return createCommand('tree.updatePoint', 'Update point', (draft) => {
    const node = draft.nodes[pointId];
    if (node?.kind !== 'point') {
      throw new Error(`Point "${pointId}" does not exist.`);
    }
    if (patch.name !== undefined) node.name = patch.name;
    if (patch.positionMm !== undefined) node.positionMm = { ...patch.positionMm };
    if (patch.source !== undefined) node.source = castDraft(patch.source);
  });
}

/** Adds a construction axis under a parent container. */
export function addAxisCommand(node: AxisNode): Command {
  return addNodeCommand(node);
}

/** Adds a construction point under a parent container. */
export function addPointCommand(node: PointNode): Command {
  return addNodeCommand(node);
}
