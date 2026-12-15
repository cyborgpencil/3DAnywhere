import {
  addSketchConstraintCommand,
  addSketchDimensionCommand,
  addSketchEntitiesCommand,
  createSketchCommand,
  deleteSketchConstraintCommand,
  getSketchNode,
  isContainerNode,
  isReferenceEntity,
  removeSketchDimensionCommand,
  removeSketchEntityCommand,
  setActiveSketchCommand,
  type Command,
  type DocumentNode,
  type NodeId,
  type ProjectDocument,
  type SketchEntity,
  type SketchNode,
  type SketchPointEntity,
} from '@3da/core';
import { sketchToWorld, worldToSketch } from '../../../features/view-cube/src/index';
import { resolvePlaneNodeFrame } from '../sketchProjection';
import type { AppRuntime } from '../runtime';

export type SendSketchTarget =
  { readonly kind: 'new-sketch' } | { readonly kind: 'node'; readonly nodeId: NodeId };

export type SendSketchOutlinerTarget = {
  readonly id: NodeId;
  readonly name: string;
  readonly kind: DocumentNode['kind'];
  readonly detail: string;
};

export type SendSketchPlan = {
  readonly commands: readonly Command[];
  readonly targetSketchId: NodeId;
  readonly targetLabel: string;
  readonly movedCount: number;
};

function targetDetailForNode(node: DocumentNode): string {
  switch (node.kind) {
    case 'sketch':
      return node.space === '3d' ? '3D Sketch' : 'Sketch';
    case 'plane':
      return 'Plane · New sketch';
    case 'folder':
      return 'Folder · New sketch';
    case 'component':
      return 'Component · New sketch';
    case 'assembly':
      return 'Assembly · New sketch';
    case 'body':
      return 'Body · New sibling sketch';
    case 'axis':
      return 'Axis · New sibling sketch';
    case 'point':
      return 'Point · New sibling sketch';
    case 'image':
      return 'Image · New sibling sketch';
    case 'scan':
      return 'Scan · New sibling sketch';
    case 'draw-layer':
      return 'Layer · New sketch';
    case 'svg-document':
      return 'Document · New sketch';
  }
}

/** Collects every valid Outliner document item that selected sketch entities can be sent to. */
export function collectSendSketchTargets(
  doc: ProjectDocument,
  sourceSketchId: NodeId,
): readonly SendSketchOutlinerTarget[] {
  const out: SendSketchOutlinerTarget[] = [];
  const seen = new Set<NodeId>();
  const visit = (id: NodeId): void => {
    if (seen.has(id)) return;
    seen.add(id);
    const node = doc.nodes[id];
    if (!node) return;
    if (node.kind === 'folder' && node.role === 'images') return;
    if (node.id !== sourceSketchId) {
      out.push({
        id: node.id,
        name: node.name,
        kind: node.kind,
        detail: targetDetailForNode(node),
      });
    }
    if (isContainerNode(node)) {
      for (const childId of node.childIds) {
        visit(childId);
      }
    }
  };
  visit(doc.rootAssemblyId);
  for (const node of Object.values(doc.nodes)) {
    if (!seen.has(node.id)) visit(node.id);
  }
  return out;
}

function referencedPointIds(entity: SketchEntity): readonly NodeId[] {
  switch (entity.kind) {
    case 'point':
      return [entity.id];
    case 'line':
      return [entity.startPointId, entity.endPointId];
    case 'circle':
    case 'ellipse':
      return [entity.centerPointId];
    case 'arc':
      return [entity.startPointId, entity.endPointId, entity.midPointId];
    case 'spline':
      return entity.controlPointIds;
  }
}

function remapEntityPointRefs(
  entity: SketchEntity,
  pointMap: ReadonlyMap<NodeId, NodeId>,
): SketchEntity {
  const map = (id: NodeId): NodeId => pointMap.get(id) ?? id;
  switch (entity.kind) {
    case 'point':
      return { ...entity, id: map(entity.id) };
    case 'line':
      return {
        ...entity,
        startPointId: map(entity.startPointId),
        endPointId: map(entity.endPointId),
      };
    case 'circle':
    case 'ellipse':
      return { ...entity, centerPointId: map(entity.centerPointId) };
    case 'arc':
      return {
        ...entity,
        startPointId: map(entity.startPointId),
        endPointId: map(entity.endPointId),
        midPointId: map(entity.midPointId),
      };
    case 'spline':
      return { ...entity, controlPointIds: entity.controlPointIds.map(map) };
  }
}

function remapPointEntity(
  doc: ProjectDocument,
  sourceSketch: SketchNode,
  pt: SketchPointEntity,
  newId: NodeId,
  targetPlaneId: NodeId,
  targetIs3D: boolean,
): SketchPointEntity {
  if (targetIs3D) {
    if (sourceSketch.space === '3d') {
      return { ...pt, id: newId };
    }
    const frame = resolvePlaneNodeFrame(doc, sourceSketch.planeId);
    const w = sketchToWorld({ x: pt.xMm, y: pt.yMm }, frame);
    return { ...pt, id: newId, xMm: w.x, yMm: w.y, zMm: w.z };
  }
  if (sourceSketch.space !== '3d' && sourceSketch.planeId === targetPlaneId) {
    return { ...pt, id: newId, zMm: undefined };
  }
  const world =
    sourceSketch.space === '3d'
      ? { x: pt.xMm, y: pt.yMm, z: pt.zMm ?? 0 }
      : sketchToWorld({ x: pt.xMm, y: pt.yMm }, resolvePlaneNodeFrame(doc, sourceSketch.planeId));
  const projected = worldToSketch(world, resolvePlaneNodeFrame(doc, targetPlaneId));
  return { ...pt, id: newId, xMm: projected.x, yMm: projected.y, zMm: undefined };
}

function nextNewSketchLabel(doc: ProjectDocument, space?: '2d' | '3d'): string {
  let count = 0;
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'sketch' && (space === '3d' ? node.space === '3d' : node.space !== '3d')) {
      count += 1;
    }
  }
  return space === '3d' ? `3D Sketch ${String(count + 1)}` : `Sketch ${String(count + 1)}`;
}

type ResolvedTarget = {
  readonly targetSketchId: NodeId;
  readonly targetPlaneId: NodeId;
  readonly targetIs3D: boolean;
  readonly targetLabel: string;
  readonly existingTarget: SketchNode | null;
  readonly createCommand: Command | null;
};

function resolveSendTarget(
  doc: ProjectDocument,
  sourceSketch: SketchNode,
  target: SendSketchTarget,
  nextId: () => NodeId,
): ResolvedTarget {
  const newSketchId = nextId();
  if (target.kind === 'new-sketch') {
    const label = nextNewSketchLabel(doc, sourceSketch.space);
    return {
      targetSketchId: newSketchId,
      targetPlaneId: sourceSketch.planeId,
      targetIs3D: sourceSketch.space === '3d',
      targetLabel: label,
      existingTarget: null,
      createCommand: createSketchCommand({
        id: newSketchId,
        name: label,
        parentId: sourceSketch.parentId ?? doc.activeComponentId,
        planeId: sourceSketch.planeId,
        space: sourceSketch.space,
        activate: true,
      }),
    };
  }
  const node = doc.nodes[target.nodeId];
  if (!node || node.id === sourceSketch.id) {
    throw new Error('Select a different Outliner item to send entities to.');
  }
  if (node.kind === 'sketch') {
    return {
      targetSketchId: node.id,
      targetPlaneId: node.planeId,
      targetIs3D: node.space === '3d',
      targetLabel: node.name,
      existingTarget: node,
      createCommand: null,
    };
  }
  const planeId = node.kind === 'plane' ? node.id : sourceSketch.planeId;
  const parentId =
    node.kind === 'component' || (node.kind === 'folder' && node.role !== 'images')
      ? node.id
      : node.kind === 'assembly'
        ? doc.activeComponentId
        : (node.parentId ?? doc.activeComponentId);
  const space = node.kind === 'plane' ? '2d' : sourceSketch.space;
  const label = nextNewSketchLabel(doc, space);
  return {
    targetSketchId: newSketchId,
    targetPlaneId: planeId,
    targetIs3D: space === '3d',
    targetLabel: node.kind === 'plane' ? `${label} (${node.name})` : `${label} in ${node.name}`,
    existingTarget: null,
    createCommand: createSketchCommand({
      id: newSketchId,
      name: label,
      parentId,
      planeId,
      space,
      activate: true,
    }),
  };
}

function extractSelectionSets(sourceSketch: SketchNode, entityIds: readonly NodeId[]) {
  const selectedNonPoints: SketchEntity[] = [];
  const selectedNonPointIds = new Set<NodeId>();
  const explicitPointIds = new Set<NodeId>();
  for (const id of entityIds) {
    const ent = sourceSketch.entities[id];
    if (!ent || isReferenceEntity(ent)) continue;
    if (ent.kind === 'point') explicitPointIds.add(id);
    else if (!selectedNonPointIds.has(id)) {
      selectedNonPointIds.add(id);
      selectedNonPoints.push(ent);
    }
  }
  const remainingPointRefs = new Set<NodeId>();
  const neededPointIds = new Set<NodeId>(explicitPointIds);
  for (const ent of Object.values(sourceSketch.entities)) {
    if (ent.kind === 'point') continue;
    const refs = referencedPointIds(ent);
    const targetSet = selectedNonPointIds.has(ent.id) ? neededPointIds : remainingPointRefs;
    for (const pid of refs) targetSet.add(pid);
  }
  return {
    selectedNonPoints,
    selectedNonPointIds,
    explicitPointIds,
    remainingPointRefs,
    neededPointIds,
  };
}

function buildTransferredRecords(
  doc: ProjectDocument,
  sourceSketch: SketchNode,
  resolved: ResolvedTarget,
  sets: ReturnType<typeof extractSelectionSets>,
  nextId: () => NodeId,
) {
  const movedPointIds = new Set<NodeId>();
  const pointIdMap = new Map<NodeId, NodeId>();
  const entitiesToAdd: SketchEntity[] = [];
  for (const pid of sets.neededPointIds) {
    const pt = sourceSketch.entities[pid];
    if (pt?.kind !== 'point') continue;
    const isShared = sets.remainingPointRefs.has(pid);
    const targetPid = isShared || resolved.existingTarget?.entities[pid] ? nextId() : pid;
    if (!isShared) movedPointIds.add(pid);
    pointIdMap.set(pid, targetPid);
    entitiesToAdd.push(
      remapPointEntity(
        doc,
        sourceSketch,
        pt,
        targetPid,
        resolved.targetPlaneId,
        resolved.targetIs3D,
      ),
    );
  }
  const entityIdMap = new Map<NodeId, NodeId>(pointIdMap);
  for (const ent of sets.selectedNonPoints) {
    const targetEid = resolved.existingTarget?.entities[ent.id] ? nextId() : ent.id;
    entityIdMap.set(ent.id, targetEid);
    entitiesToAdd.push({ ...remapEntityPointRefs(ent, pointIdMap), id: targetEid });
  }
  const removedSourceIds = new Set<NodeId>([...sets.selectedNonPointIds, ...movedPointIds]);
  const transferSet = new Set<NodeId>([...sets.selectedNonPointIds, ...sets.neededPointIds]);
  const filterMap = <T extends { readonly id: NodeId; readonly entityIds: readonly NodeId[] }>(
    records: Readonly<Record<NodeId, T>>,
  ) => {
    const toAdd: T[] = [];
    const toRemove: NodeId[] = [];
    for (const rec of Object.values(records)) {
      const touches = rec.entityIds.some((id) => transferSet.has(id));
      if (touches && rec.entityIds.every((id) => transferSet.has(id))) {
        toAdd.push({
          ...rec,
          id: nextId(),
          entityIds: rec.entityIds.map((id) => entityIdMap.get(id) ?? id),
        });
      }
      if (rec.entityIds.some((id) => removedSourceIds.has(id))) toRemove.push(rec.id);
    }
    return { toAdd, toRemove };
  };
  return {
    movedPointIds,
    entitiesToAdd,
    constraints: filterMap(sourceSketch.constraints),
    dims: filterMap(sourceSketch.dimensions),
  };
}

/** Plans a single undoable command batch moving selected sketch entities to another sketch or Outliner target. */
export function planSendSketchEntities(
  doc: ProjectDocument,
  sourceSketchId: NodeId,
  entityIds: readonly NodeId[],
  target: SendSketchTarget,
  nextId: () => NodeId,
): SendSketchPlan | null {
  const sourceSketch = getSketchNode(doc, sourceSketchId);
  if (!sourceSketch) return null;
  const sets = extractSelectionSets(sourceSketch, entityIds);
  if (sets.selectedNonPoints.length === 0 && sets.explicitPointIds.size === 0) return null;

  const resolved = resolveSendTarget(doc, sourceSketch, target, nextId);
  const built = buildTransferredRecords(doc, sourceSketch, resolved, sets, nextId);
  const commands: Command[] = [];
  if (resolved.createCommand) commands.push(resolved.createCommand);
  for (const cid of built.constraints.toRemove)
    commands.push(deleteSketchConstraintCommand(sourceSketchId, cid));
  for (const did of built.dims.toRemove)
    commands.push(removeSketchDimensionCommand(sourceSketchId, did));
  for (const eid of sets.selectedNonPointIds)
    commands.push(removeSketchEntityCommand(sourceSketchId, eid));
  for (const pid of built.movedPointIds) {
    if (sourceSketch.entities[pid]) commands.push(removeSketchEntityCommand(sourceSketchId, pid));
  }
  if (built.entitiesToAdd.length > 0)
    commands.push(addSketchEntitiesCommand(resolved.targetSketchId, built.entitiesToAdd));
  for (const c of built.constraints.toAdd)
    commands.push(addSketchConstraintCommand(resolved.targetSketchId, c));
  for (const d of built.dims.toAdd)
    commands.push(addSketchDimensionCommand(resolved.targetSketchId, d));
  if (resolved.existingTarget && doc.activeSketchId === sourceSketchId) {
    commands.push(setActiveSketchCommand(resolved.targetSketchId));
  }
  const movedCount =
    sets.selectedNonPoints.length > 0 ? sets.selectedNonPoints.length : sets.explicitPointIds.size;
  return {
    commands,
    targetSketchId: resolved.targetSketchId,
    targetLabel: resolved.targetLabel,
    movedCount,
  };
}

/** Moves currently selected sketch entities into `target` in one undoable batch. */
export function executeSendSketch(
  runtime: AppRuntime,
  target: SendSketchTarget,
  showToast?: (text: string, tone?: 'success' | 'warn') => void,
): boolean {
  const doc = runtime.store.getDocument();
  const sourceSketchId = doc.activeSketchId;
  if (!sourceSketchId) {
    showToast?.('Open a sketch and select geometry first.', 'warn');
    return false;
  }
  const selectedIds = runtime.sketchSelection.getSnapshot().entityIds;
  if (selectedIds.length === 0) {
    showToast?.('Select sketch geometry first, then choose Send sketch.', 'warn');
    return false;
  }
  const plan = planSendSketchEntities(doc, sourceSketchId, selectedIds, target, runtime.nextId);
  if (!plan || plan.commands.length === 0) {
    showToast?.('Selected reference geometry cannot be moved.', 'warn');
    return false;
  }
  runtime.store.dispatchBatch('Send sketch', plan.commands);
  runtime.sketchSelection.clear();
  const unitWord = plan.movedCount === 1 ? 'entity' : 'entities';
  showToast?.(`Sent ${String(plan.movedCount)} ${unitWord} to ${plan.targetLabel}`);
  return true;
}
