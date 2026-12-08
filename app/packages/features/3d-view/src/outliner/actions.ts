import {
  addNodeCommand,
  deleteSketchConstraintCommand,
  duplicateNodeCommand,
  isContainerNode,
  removeNodeCommand,
  renameNodeCommand,
  reorderChildNodeCommand,
  reparentNodeCommand,
  setActiveComponentCommand,
  setActiveSketchCommand,
  setNodeLockedCommand,
  setNodeVisibilityCommand,
  type DocumentStore,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import { addTargetId, canReparentKind } from './tree';
import { isNodeShown } from './visibility';

function uniqueName(doc: ProjectDocument, parentId: NodeId, prefix: string): string {
  const parent = doc.nodes[parentId];
  const used = new Set<string>();
  if (parent && isContainerNode(parent)) {
    for (const childId of parent.childIds) {
      const child = doc.nodes[childId];
      if (child) {
        used.add(child.name);
      }
    }
  }
  let n = 1;
  let name = `${prefix} ${String(n)}`;
  while (used.has(name)) {
    n += 1;
    name = `${prefix} ${String(n)}`;
  }
  return name;
}

function basePlane(
  id: NodeId,
  parentId: NodeId,
  name: 'XY' | 'XZ' | 'YZ',
  normal: { x: number; y: number; z: number },
  xAxis: { x: number; y: number; z: number },
) {
  return {
    id,
    kind: 'plane' as const,
    name: `${name} Plane`,
    parentId,
    visible: true,
    locked: true,
    originMm: { x: 0, y: 0, z: 0 },
    normal,
    xAxis,
    source: { kind: 'base' as const, plane: name },
  };
}

/** Adds a folder under the selected container (or a sensible fallback). */
export function addFolder(
  store: DocumentStore,
  selectedId: NodeId | null,
  nextId: IdGenerator,
): NodeId {
  const doc = store.getDocument();
  let parentId = addTargetId(doc, selectedId);
  const parent = doc.nodes[parentId];
  if (!parent || !isContainerNode(parent) || !canReparentKind('folder', parent.kind)) {
    parentId = doc.rootAssemblyId;
  }
  const id = nextId();
  store.dispatch(
    addNodeCommand({
      id,
      kind: 'folder',
      name: uniqueName(store.getDocument(), parentId, 'Folder'),
      parentId,
      visible: true,
      locked: false,
      childIds: [],
    }),
  );
  return id;
}

export type AddComponentOptions = {
  readonly name?: string | undefined;
  readonly parentId?: NodeId | undefined;
  readonly activate?: boolean | undefined;
};

/** Adds a component with base planes and optionally makes it the active component. */
export function addComponent(
  store: DocumentStore,
  selectedId: NodeId | null,
  nextId: IdGenerator,
  opts?: AddComponentOptions,
): NodeId {
  const doc = store.getDocument();
  let parentId = opts?.parentId ?? addTargetId(doc, selectedId);
  const parent = doc.nodes[parentId];
  if (!parent || !isContainerNode(parent) || !canReparentKind('component', parent.kind)) {
    parentId = doc.rootAssemblyId;
  }
  const id = nextId();
  const xy = nextId();
  const xz = nextId();
  const yz = nextId();
  const requested = opts?.name?.trim();
  const name =
    requested && requested.length > 0 ? requested : uniqueName(doc, parentId, 'Component');
  const activate = opts?.activate ?? true;
  store.dispatchBatch(`Add ${name}`, [
    addNodeCommand({
      id,
      kind: 'component',
      name,
      parentId,
      visible: true,
      locked: false,
      childIds: [xy, xz, yz],
      features: [],
      rollback: { mode: 'end' },
    }),
    addNodeCommand(basePlane(xy, id, 'XY', { x: 0, y: 0, z: 1 }, { x: 1, y: 0, z: 0 })),
    addNodeCommand(basePlane(xz, id, 'XZ', { x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 })),
    addNodeCommand(basePlane(yz, id, 'YZ', { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 })),
    ...(activate ? [setActiveComponentCommand(id)] : []),
  ]);
  return id;
}

/** Hides every other body/sketch/folder/component under the same parent. */
export function isolateNode(store: DocumentStore, nodeId: NodeId): void {
  const doc = store.getDocument();
  const node = doc.nodes[nodeId];
  if (!node || node.parentId === null) {
    return;
  }
  const parent = doc.nodes[node.parentId];
  if (!parent || !isContainerNode(parent)) {
    return;
  }
  const commands = [
    setNodeVisibilityCommand(nodeId, true),
    ...parent.childIds
      .filter((id) => id !== nodeId)
      .map((id) => setNodeVisibilityCommand(id, false)),
  ];
  store.dispatchBatch(`Isolate ${node.name}`, commands);
}

/** Unhides every node in the project. */
export function showAllNodes(store: DocumentStore): void {
  const commands = Object.values(store.getDocument().nodes)
    .filter((node) => !node.visible)
    .map((node) => setNodeVisibilityCommand(node.id, true));
  if (commands.length > 0) {
    store.dispatchBatch('Show all', commands);
  }
}

export function moveNode(store: DocumentStore, nodeId: NodeId, direction: -1 | 1): void {
  const doc = store.getDocument();
  const node = doc.nodes[nodeId];
  if (!node || node.parentId === null || node.locked) {
    return;
  }
  const parent = doc.nodes[node.parentId];
  if (!parent || !isContainerNode(parent)) {
    return;
  }
  const from = parent.childIds.indexOf(nodeId);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= parent.childIds.length) {
    return;
  }
  store.dispatch(reorderChildNodeCommand(parent.id, nodeId, to));
}

export {
  deleteSketchConstraintCommand,
  duplicateNodeCommand,
  removeNodeCommand,
  renameNodeCommand,
  reparentNodeCommand,
  setActiveComponentCommand,
  setActiveSketchCommand,
  setNodeLockedCommand,
  setNodeVisibilityCommand,
  isNodeShown,
};
