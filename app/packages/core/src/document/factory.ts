import { defaultUnitSettings, type DisplayUnit } from '../units/units';
import { createId, type IdGenerator, type NodeId } from './ids';
import {
  CURRENT_SCHEMA_VERSION,
  type AssemblyNode,
  type BasePlaneName,
  type CameraState,
  type ComponentNode,
  type ContainerNode,
  type DocumentNode,
  type ImageNode,
  type PlaneNode,
  type ProjectDocument,
  type SketchNode,
  type Vec3,
} from './types';

export type CreateDocumentOptions = {
  readonly name?: string;
  readonly displayUnit?: DisplayUnit;
  readonly idGenerator?: IdGenerator;
};

function createBasePlaneNode(
  id: NodeId,
  parentId: NodeId,
  plane: BasePlaneName,
  normal: Vec3,
  xAxis: Vec3,
): PlaneNode {
  return {
    id,
    kind: 'plane',
    name: `${plane} Plane`,
    parentId,
    visible: true,
    locked: true,
    originMm: { x: 0, y: 0, z: 0 },
    normal,
    xAxis,
    source: { kind: 'base', plane },
  };
}

/** Creates an empty project document with root Assembly 1, Component 1, and base planes. */
export function createDocument(options?: CreateDocumentOptions): ProjectDocument {
  const nextId = options?.idGenerator ?? createId;
  const projectId = nextId();
  const rootAssemblyId = nextId();
  const activeComponentId = nextId();
  const xyId = nextId();
  const xzId = nextId();
  const yzId = nextId();

  const rootAssembly: AssemblyNode = {
    id: rootAssemblyId,
    kind: 'assembly',
    name: 'Assembly 1',
    parentId: null,
    visible: true,
    locked: false,
    childIds: [activeComponentId],
  };

  const component: ComponentNode = {
    id: activeComponentId,
    kind: 'component',
    name: 'Component 1',
    parentId: rootAssemblyId,
    visible: true,
    locked: false,
    childIds: [xyId, xzId, yzId],
    features: [],
    rollback: { mode: 'end' },
  };

  const xyPlane = createBasePlaneNode(
    xyId,
    activeComponentId,
    'XY',
    { x: 0, y: 0, z: 1 },
    { x: 1, y: 0, z: 0 },
  );
  const xzPlane = createBasePlaneNode(
    xzId,
    activeComponentId,
    'XZ',
    { x: 0, y: 1, z: 0 },
    { x: 1, y: 0, z: 0 },
  );
  const yzPlane = createBasePlaneNode(
    yzId,
    activeComponentId,
    'YZ',
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
  );

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id: projectId,
    name: options?.name ?? 'Untitled',
    units: defaultUnitSettings(options?.displayUnit),
    rootAssemblyId,
    activeComponentId,
    activeSketchId: null,
    nodes: {
      [rootAssemblyId]: rootAssembly,
      [activeComponentId]: component,
      [xyId]: xyPlane,
      [xzId]: xzPlane,
      [yzId]: yzPlane,
    },
  };
}

/** Creates the default non-undoable orthographic camera state. */
export function createDefaultCamera(): CameraState {
  return {
    position: { x: 0, y: 0, z: 200 },
    target: { x: 0, y: 0, z: 0 },
    up: { x: 0, y: 1, z: 0 },
    projection: 'orthographic',
    zoom: 1,
  };
}

/** Type guard for document nodes that own child nodes. */
export function isContainerNode(node: DocumentNode): node is ContainerNode {
  return (
    node.kind === 'assembly' ||
    node.kind === 'component' ||
    node.kind === 'folder' ||
    node.kind === 'draw-layer' ||
    node.kind === 'svg-document'
  );
}

/** Looks up a node by id from a project document. */
export function getNode(doc: ProjectDocument, nodeId: NodeId): DocumentNode | undefined {
  return doc.nodes[nodeId];
}

/** Returns resolved direct child nodes for a container node. */
export function getNodeChildren(doc: ProjectDocument, parentId: NodeId): readonly DocumentNode[] {
  const parent = doc.nodes[parentId];
  if (!parent || !isContainerNode(parent)) {
    return [];
  }
  const children: DocumentNode[] = [];
  for (const childId of parent.childIds) {
    const child = doc.nodes[childId];
    if (child) {
      children.push(child);
    }
  }
  return children;
}

/** Looks up a SketchNode by id, returning undefined if absent or of another kind. */
export function getSketchNode(doc: ProjectDocument, sketchId: NodeId): SketchNode | undefined {
  const node = doc.nodes[sketchId];
  return node?.kind === 'sketch' ? node : undefined;
}

/** Looks up a ComponentNode by id, returning undefined if absent or of another kind. */
export function getComponentNode(
  doc: ProjectDocument,
  componentId: NodeId,
): ComponentNode | undefined {
  const node = doc.nodes[componentId];
  return node?.kind === 'component' ? node : undefined;
}

/** Returns all image nodes in the document in tree/record order. */
export function getImageNodes(doc: ProjectDocument): readonly ImageNode[] {
  return Object.values(doc.nodes).filter((node): node is ImageNode => node.kind === 'image');
}

/** Finds a base plane node ID under the specified (or active) component. */
export function findBasePlaneId(
  doc: ProjectDocument,
  plane: BasePlaneName = 'XY',
  componentId?: NodeId,
): NodeId | undefined {
  const targetCompId = componentId ?? doc.activeComponentId;
  const comp = getComponentNode(doc, targetCompId);
  if (comp) {
    for (const childId of comp.childIds) {
      const child = doc.nodes[childId];
      if (child?.kind === 'plane' && child.source.kind === 'base' && child.source.plane === plane) {
        return child.id;
      }
    }
  }
  for (const node of Object.values(doc.nodes)) {
    if (
      node.kind === 'plane' &&
      node.parentId === targetCompId &&
      node.source.kind === 'base' &&
      node.source.plane === plane
    ) {
      return node.id;
    }
  }
  return undefined;
}

function collectNestedSketchIds(
  doc: ProjectDocument,
  rootContainerId: NodeId,
  seen: Set<NodeId>,
  out: NodeId[],
): void {
  const stack: NodeId[] = [rootContainerId];
  const visitedContainers = new Set<NodeId>();
  while (stack.length > 0) {
    const cid = stack.pop();
    if (!cid || visitedContainers.has(cid)) continue;
    visitedContainers.add(cid);
    const container = doc.nodes[cid];
    if (!container || !isContainerNode(container)) continue;
    for (const childId of container.childIds) {
      const child = doc.nodes[childId];
      if (!child) continue;
      if (child.kind === 'sketch') {
        if (!seen.has(child.id)) {
          seen.add(child.id);
          out.push(child.id);
        }
      } else if (isContainerNode(child)) {
        stack.push(child.id);
      }
    }
  }
}

/** Returns every SketchNode ID in the active component (including its 2D folder/subcontainers) in chronological tree order. */
export function collectComponentAnd2DSketchIds(doc: ProjectDocument): readonly NodeId[] {
  const seen = new Set<NodeId>();
  const out: NodeId[] = [];
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind === 'component') {
    for (const id of comp.childIds) {
      const node = doc.nodes[id];
      if (node?.kind === 'sketch' && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      } else if (node?.kind === 'folder' && node.role !== 'images') {
        collectNestedSketchIds(doc, node.id, seen, out);
      }
    }
  }
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'folder' && node.role === '2d') {
      collectNestedSketchIds(doc, node.id, seen, out);
    }
  }
  return out;
}
