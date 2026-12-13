import type { IdGenerator, NodeId } from '../document/ids';
import { isContainerNode } from '../document/factory';
import type {
  DocumentNode,
  Feature,
  ProjectDocument,
  SketchConstraint,
  SketchDimension,
  SketchEntity,
  SketchNode,
} from '../document/types';
import { createCommand } from './createCommand';
import { type Draft } from './immer';
import type { Command } from './types';

const DUPLICATABLE = new Set(['component', 'folder', 'sketch']);

function nextCopyName(name: string, used: ReadonlySet<string>): string {
  const match = /^(.*?)(?: (\d+))?$/.exec(name);
  const base = match?.[1] ?? name;
  let n = match?.[2] !== undefined ? Number(match[2]) + 1 : 2;
  let candidate = `${base} ${String(n)}`;
  while (used.has(candidate)) {
    n += 1;
    candidate = `${base} ${String(n)}`;
  }
  return candidate;
}

function siblingNames(draft: Draft<ProjectDocument>, parentId: NodeId): Set<string> {
  const parent = draft.nodes[parentId];
  const names = new Set<string>();
  if (!parent || !isContainerNode(parent)) {
    return names;
  }
  for (const childId of parent.childIds) {
    const child = draft.nodes[childId];
    if (child) {
      names.add(child.name);
    }
  }
  return names;
}

function remap(id: NodeId, idMap: ReadonlyMap<NodeId, NodeId>): NodeId {
  return idMap.get(id) ?? id;
}

function remapBodyRef(id: NodeId, idMap: ReadonlyMap<NodeId, NodeId>): NodeId {
  const direct = idMap.get(id);
  if (direct !== undefined) {
    return direct;
  }
  if (id.endsWith('.A') || id.endsWith('.B')) {
    const base = idMap.get(id.slice(0, -2));
    if (base !== undefined) {
      return `${base}${id.slice(-2)}`;
    }
  }
  return id;
}

function cloneEntity(entity: SketchEntity, idMap: ReadonlyMap<NodeId, NodeId>): SketchEntity {
  const id = remap(entity.id, idMap);
  if (entity.kind === 'point') {
    return { ...entity, id };
  }
  if (entity.kind === 'line') {
    return {
      ...entity,
      id,
      startPointId: remap(entity.startPointId, idMap),
      endPointId: remap(entity.endPointId, idMap),
    };
  }
  if (entity.kind === 'circle' || entity.kind === 'ellipse') {
    return { ...entity, id, centerPointId: remap(entity.centerPointId, idMap) };
  }
  if (entity.kind === 'arc') {
    return {
      ...entity,
      id,
      startPointId: remap(entity.startPointId, idMap),
      endPointId: remap(entity.endPointId, idMap),
      midPointId: remap(entity.midPointId, idMap),
    };
  }
  return {
    ...entity,
    id,
    controlPointIds: entity.controlPointIds.map((pointId) => remap(pointId, idMap)),
  };
}

function cloneSketchContents(
  sketch: SketchNode,
  idMap: ReadonlyMap<NodeId, NodeId>,
): Pick<SketchNode, 'entities' | 'dimensions' | 'constraints'> {
  const entities: Record<NodeId, SketchEntity> = {};
  for (const entity of Object.values(sketch.entities)) {
    const cloned = cloneEntity(entity, idMap);
    entities[cloned.id] = cloned;
  }
  const dimensions: Record<NodeId, SketchDimension> = {};
  for (const dim of Object.values(sketch.dimensions)) {
    const id = remap(dim.id, idMap);
    dimensions[id] = {
      ...dim,
      id,
      entityIds: dim.entityIds.map((entityId) => remap(entityId, idMap)),
    };
  }
  const constraints: Record<NodeId, SketchConstraint> = {};
  for (const con of Object.values(sketch.constraints)) {
    const id = remap(con.id, idMap);
    constraints[id] = {
      ...con,
      id,
      entityIds: con.entityIds.map((entityId) => remap(entityId, idMap)),
    };
  }
  return { entities, dimensions, constraints };
}

function cloneSplitTool(
  tool: Extract<Feature, { kind: 'split' }>['tool'],
  idMap: ReadonlyMap<NodeId, NodeId>,
): Extract<Feature, { kind: 'split' }>['tool'] {
  if (tool.kind === 'face') {
    return { ...tool, face: { ...tool.face, featureId: remap(tool.face.featureId, idMap) } };
  }
  if (tool.kind === 'body') {
    return { ...tool, toolBodyId: remapBodyRef(tool.toolBodyId, idMap) };
  }
  return { ...tool };
}

function cloneSketchBackedFeature(
  feature: Extract<Feature, { readonly sketchId: NodeId; readonly profileId: NodeId | null }>,
  id: NodeId,
  idMap: ReadonlyMap<NodeId, NodeId>,
): Feature {
  const sketchId = remap(feature.sketchId, idMap);
  const profileId = feature.profileId === null ? null : remap(feature.profileId, idMap);
  if (feature.kind === 'cut') {
    return {
      ...feature,
      id,
      sketchId,
      profileId,
      targetBodyIds: feature.targetBodyIds.map((bodyId) => remap(bodyId, idMap)),
    };
  }
  if (feature.kind === 'revolve') {
    return {
      ...feature,
      id,
      sketchId,
      profileId,
      axis:
        feature.axis.kind === 'line'
          ? { kind: 'line', entityId: remap(feature.axis.entityId, idMap) }
          : feature.axis,
      ...(feature.targetBodyIds !== undefined
        ? { targetBodyIds: feature.targetBodyIds.map((bodyId) => remapBodyRef(bodyId, idMap)) }
        : {}),
    };
  }
  return { ...feature, id, sketchId, profileId };
}

function cloneExtraSolidFeature(
  feature: Extract<
    Feature,
    {
      readonly kind:
        'shell' | 'draft' | 'sweep' | 'loft' | 'circular-pattern' | 'mirror-body' | 'direct-edit';
    }
  >,
  id: NodeId,
  idMap: ReadonlyMap<NodeId, NodeId>,
): Feature {
  if (feature.kind === 'shell') {
    return {
      ...feature,
      id,
      bodyId: remapBodyRef(feature.bodyId, idMap),
      openFaces: feature.openFaces.map((f) => ({ ...f, featureId: remap(f.featureId, idMap) })),
    };
  }
  if (feature.kind === 'draft') {
    return {
      ...feature,
      id,
      bodyId: remapBodyRef(feature.bodyId, idMap),
      neutralPlane: remap(feature.neutralPlane, idMap),
      faces: feature.faces.map((f) => ({ ...f, featureId: remap(f.featureId, idMap) })),
    };
  }
  if (feature.kind === 'sweep') {
    return {
      ...feature,
      id,
      profileSketchId: remap(feature.profileSketchId, idMap),
      pathSketchId: remap(feature.pathSketchId, idMap),
      ...(feature.targetBodyIds
        ? { targetBodyIds: feature.targetBodyIds.map((b) => remapBodyRef(b, idMap)) }
        : {}),
    };
  }
  if (feature.kind === 'loft') {
    return {
      ...feature,
      id,
      profileSketchIds: feature.profileSketchIds.map((s) => remap(s, idMap)),
      ...(feature.targetBodyIds
        ? { targetBodyIds: feature.targetBodyIds.map((b) => remapBodyRef(b, idMap)) }
        : {}),
    };
  }
  if (feature.kind === 'circular-pattern') {
    return {
      ...feature,
      id,
      bodyId: remapBodyRef(feature.bodyId, idMap),
      axis:
        feature.axis.kind === 'axis-node'
          ? { kind: 'axis-node', axisId: remap(feature.axis.axisId, idMap) }
          : { ...feature.axis },
    };
  }
  if (feature.kind === 'mirror-body') {
    return {
      ...feature,
      id,
      bodyId: remapBodyRef(feature.bodyId, idMap),
      plane:
        feature.plane.kind === 'plane-node'
          ? { kind: 'plane-node', planeId: remap(feature.plane.planeId, idMap) }
          : { ...feature.plane },
    };
  }
  return {
    ...feature,
    id,
    bodyId: remapBodyRef(feature.bodyId, idMap),
    face: { ...feature.face, featureId: remap(feature.face.featureId, idMap) },
  };
}

function cloneBridgeFeature(
  feature: Extract<Feature, { readonly kind: 'bridge' }>,
  id: NodeId,
  idMap: ReadonlyMap<NodeId, NodeId>,
): Feature {
  const profile =
    feature.profile.kind === 'sketch'
      ? {
          ...feature.profile,
          sketchId: remap(feature.profile.sketchId, idMap),
          ...(feature.profile.profileId !== undefined && feature.profile.profileId !== null
            ? { profileId: remap(feature.profile.profileId, idMap) }
            : {}),
        }
      : feature.profile;
  return {
    ...feature,
    id,
    nodeA: {
      sketchId: remap(feature.nodeA.sketchId, idMap),
      pointId: remap(feature.nodeA.pointId, idMap),
    },
    ...(feature.nodeB !== undefined
      ? {
          nodeB: {
            sketchId: remap(feature.nodeB.sketchId, idMap),
            pointId: remap(feature.nodeB.pointId, idMap),
          },
        }
      : {}),
    profile,
    ...(feature.targetBodyIds !== undefined
      ? { targetBodyIds: feature.targetBodyIds.map((b) => remapBodyRef(b, idMap)) }
      : {}),
  };
}

function cloneFeature(feature: Feature, idMap: ReadonlyMap<NodeId, NodeId>): Feature {
  const id = remap(feature.id, idMap);
  if (feature.kind === 'move') {
    return {
      ...feature,
      id,
      targetIds: feature.targetIds.map((targetId) => remap(targetId, idMap)),
      sketchId: feature.sketchId === undefined ? undefined : remap(feature.sketchId, idMap),
      ...(feature.pivotMm !== undefined ? { pivotMm: { ...feature.pivotMm } } : {}),
    };
  }
  if (feature.kind === 'boolean') {
    return {
      ...feature,
      id,
      targetBodyId: remapBodyRef(feature.targetBodyId, idMap),
      toolBodyIds: feature.toolBodyIds.map((bodyId) => remapBodyRef(bodyId, idMap)),
    };
  }
  if (feature.kind === 'split') {
    return {
      ...feature,
      id,
      bodyId: remapBodyRef(feature.bodyId, idMap),
      tool: cloneSplitTool(feature.tool, idMap),
    };
  }
  if (feature.kind === 'hole') {
    return {
      ...feature,
      id,
      face: { ...feature.face, featureId: remap(feature.face.featureId, idMap) },
      ...(feature.targetBodyId !== undefined
        ? { targetBodyId: remap(feature.targetBodyId, idMap) }
        : {}),
      pointsMm: feature.pointsMm.map((pt) => ({ ...pt })),
    };
  }
  if (feature.kind === 'fillet') {
    return {
      ...feature,
      id,
      edges: feature.edges.map((edge) => ({
        ...edge,
        featureId: remap(edge.featureId, idMap),
      })),
    };
  }
  if (feature.kind === 'linear-pattern') {
    return {
      ...feature,
      id,
      bodyId: remapBodyRef(feature.bodyId, idMap),
      direction: { ...feature.direction },
      ...(feature.featureIds
        ? { featureIds: feature.featureIds.map((fid) => remap(fid, idMap)) }
        : {}),
      ...(feature.direction2 ? { direction2: { ...feature.direction2 } } : {}),
      ...(feature.circularAxis ? { circularAxis: { ...feature.circularAxis } } : {}),
      ...(feature.centerMm ? { centerMm: { ...feature.centerMm } } : {}),
    };
  }
  if (feature.kind === 'bridge') {
    return cloneBridgeFeature(feature, id, idMap);
  }
  if (
    feature.kind === 'shell' ||
    feature.kind === 'draft' ||
    feature.kind === 'sweep' ||
    feature.kind === 'loft' ||
    feature.kind === 'circular-pattern' ||
    feature.kind === 'mirror-body' ||
    feature.kind === 'direct-edit'
  ) {
    return cloneExtraSolidFeature(feature, id, idMap);
  }
  return cloneSketchBackedFeature(feature, id, idMap);
}

function subtreeIds(nodes: Draft<ProjectDocument>['nodes'], rootId: NodeId): NodeId[] {
  const result: NodeId[] = [];
  const stack: NodeId[] = [rootId];
  while (stack.length > 0) {
    const currentId = stack.pop();
    if (currentId === undefined || result.includes(currentId)) {
      continue;
    }
    result.push(currentId);
    const node = nodes[currentId];
    if (node && isContainerNode(node)) {
      for (const childId of [...node.childIds].reverse()) {
        stack.push(childId);
      }
    }
  }
  return result;
}

function cloneNode(
  node: DocumentNode,
  idMap: ReadonlyMap<NodeId, NodeId>,
  copyName: string,
  rootId: NodeId,
): DocumentNode {
  const id = remap(node.id, idMap);
  const parentId = node.parentId === null ? null : remap(node.parentId, idMap);
  const base = { ...node, id, parentId, name: node.id === rootId ? copyName : node.name };
  if (isContainerNode(base)) {
    const childIds = base.childIds.map((childId) => remap(childId, idMap));
    if (base.kind === 'component') {
      const rollback =
        base.rollback.mode === 'after'
          ? { mode: 'after' as const, featureId: remap(base.rollback.featureId, idMap) }
          : base.rollback;
      return {
        ...base,
        childIds,
        features: base.features.map((feature) => cloneFeature(feature, idMap)),
        rollback,
      };
    }
    return { ...base, childIds };
  }
  if (base.kind === 'sketch') {
    return { ...base, ...cloneSketchContents(base, idMap), planeId: remap(base.planeId, idMap) };
  }
  if (base.kind === 'body') {
    return {
      ...base,
      sourceFeatureId:
        base.sourceFeatureId === null ? null : remapBodyRef(base.sourceFeatureId, idMap),
    };
  }
  return base;
}

/** Duplicates a component, folder, or sketch (and its descendants) under the same parent. */
export function duplicateNodeCommand(nodeId: NodeId, nextId: IdGenerator): Command {
  return createCommand('tree.duplicate', 'Duplicate node', (draft) => {
    const source = draft.nodes[nodeId];
    if (!source) {
      throw new Error(`Node "${nodeId}" does not exist.`);
    }
    if (!DUPLICATABLE.has(source.kind)) {
      throw new Error(`A ${source.kind} cannot be duplicated.`);
    }
    if (source.locked) {
      throw new Error(`Node "${nodeId}" is locked.`);
    }
    const parentId = source.parentId;
    if (parentId === null) {
      throw new Error('Cannot duplicate the root assembly.');
    }
    const parent = draft.nodes[parentId];
    if (!parent || !isContainerNode(parent)) {
      throw new Error(`Parent "${parentId}" is missing or not a container.`);
    }
    const ids = subtreeIds(draft.nodes, nodeId);
    const idMap = new Map<NodeId, NodeId>();
    for (const id of ids) {
      idMap.set(id, nextId());
    }
    for (const id of ids) {
      const node = draft.nodes[id];
      if (node?.kind === 'component') {
        for (const feature of node.features) {
          idMap.set(feature.id, nextId());
        }
      } else if (node?.kind === 'sketch') {
        for (const entityId of Object.keys(node.entities)) idMap.set(entityId, nextId());
        for (const dimId of Object.keys(node.dimensions)) idMap.set(dimId, nextId());
        for (const conId of Object.keys(node.constraints)) idMap.set(conId, nextId());
      }
    }
    const copyName = nextCopyName(source.name, siblingNames(draft, parentId));
    for (const id of ids) {
      const node = draft.nodes[id];
      if (!node) {
        continue;
      }
      const cloned = cloneNode(node, idMap, copyName, nodeId);
      draft.nodes[cloned.id] = cloned as Draft<DocumentNode>;
    }
    const newId = remap(nodeId, idMap);
    const insertAt = parent.childIds.indexOf(nodeId) + 1;
    parent.childIds.splice(insertAt, 0, newId);
  });
}
