import {
  isContainerNode,
  type BodyNode,
  type BooleanFeature,
  type Feature,
  type NodeId,
  type ParametricObjectInstance,
  type ProjectDocument,
  type RollbackTarget,
} from '@3da/core';

export const PARAM_GROUP_PREFIX = 'param:';
export const PARAM_BODY_PREFIX = 'param-body:';
export const BOOL_GROUP_PREFIX = 'bool:';

export type OutlinerSolidRef = {
  readonly handleId: string;
  readonly featureId: NodeId | null;
  readonly bodyId?: NodeId | undefined;
};

export type ParametricBodySlot = {
  readonly rowId: NodeId;
  readonly instanceId: NodeId;
  readonly slotId: NodeId;
  readonly name: string;
  readonly currentFeatureId: NodeId;
  readonly featureIds: readonly NodeId[];
  readonly bodyNodeId: NodeId | null;
};

export type BooleanComboGroup = {
  readonly rowId: NodeId;
  readonly featureId: NodeId;
  readonly componentId: NodeId;
  readonly name: string;
  readonly operation: BooleanFeature['operation'];
  readonly targetFeatureId: NodeId;
  readonly childBodyNodeIds: readonly NodeId[];
};

export function paramGroupRowId(instanceId: NodeId): NodeId {
  return `${PARAM_GROUP_PREFIX}${instanceId}`;
}

export function parseParamGroupRowId(rowId: NodeId): NodeId | null {
  return rowId.startsWith(PARAM_GROUP_PREFIX) ? rowId.slice(PARAM_GROUP_PREFIX.length) : null;
}

export function paramBodyRowId(instanceId: NodeId, slotId: NodeId): NodeId {
  return `${PARAM_BODY_PREFIX}${instanceId}:${slotId}`;
}

export function parseParamBodyRowId(
  rowId: NodeId,
): { readonly instanceId: NodeId; readonly slotId: NodeId } | null {
  if (!rowId.startsWith(PARAM_BODY_PREFIX)) return null;
  const rest = rowId.slice(PARAM_BODY_PREFIX.length);
  const sep = rest.indexOf(':');
  if (sep <= 0 || sep >= rest.length - 1) return null;
  return { instanceId: rest.slice(0, sep), slotId: rest.slice(sep + 1) };
}

export function boolGroupRowId(featureId: NodeId): NodeId {
  return `${BOOL_GROUP_PREFIX}${featureId}`;
}

export function parseBoolGroupRowId(rowId: NodeId): NodeId | null {
  return rowId.startsWith(BOOL_GROUP_PREFIX) ? rowId.slice(BOOL_GROUP_PREFIX.length) : null;
}

/** Slices a component's feature list up to its active rollback target. */
export function activeFeaturesForComponent(
  features: readonly Feature[],
  rollback?: RollbackTarget,
): readonly Feature[] {
  if (!rollback || rollback.mode === 'end') return features;
  if (rollback.mode === 'start') return [];
  const idx = features.findIndex((f) => f.id === rollback.featureId);
  return idx >= 0 ? features.slice(0, idx + 1) : features;
}

function indexBodiesBySourceFeature(doc: ProjectDocument): Map<NodeId, BodyNode> {
  const bySource = new Map<NodeId, BodyNode>();
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body' && node.sourceFeatureId) {
      bySource.set(node.sourceFeatureId, node);
    }
  }
  return bySource;
}

type MutableSlot = {
  readonly slotId: NodeId;
  readonly name: string;
  currentFeatureId: NodeId;
  readonly featureIds: NodeId[];
};

function findTargetSlot(
  slots: readonly MutableSlot[],
  targetId: NodeId | undefined,
): MutableSlot | undefined {
  if (targetId) {
    const exact = slots.find(
      (s) => s.currentFeatureId === targetId || s.featureIds.includes(targetId),
    );
    if (exact) return exact;
  }
  return slots[slots.length - 1];
}

function applyParamFeatureToSlots(slots: MutableSlot[], f: Feature): void {
  if (f.kind === 'extrude') {
    if (f.operation === 'new-body') {
      slots.push({ slotId: f.id, name: f.name, currentFeatureId: f.id, featureIds: [f.id] });
      return;
    }
    const target = findTargetSlot(slots, f.targetBodyIds?.[0]);
    if (target) {
      target.featureIds.push(f.id);
      return;
    }
    slots.push({ slotId: f.id, name: f.name, currentFeatureId: f.id, featureIds: [f.id] });
    return;
  }
  if (f.kind === 'loft') {
    if (f.operation === 'new-body') {
      slots.push({ slotId: f.id, name: f.name, currentFeatureId: f.id, featureIds: [f.id] });
      return;
    }
    const target = findTargetSlot(slots, f.targetBodyIds?.[0]);
    if (target) {
      target.featureIds.push(f.id);
      if (f.operation === 'cut') target.currentFeatureId = f.id;
      return;
    }
    slots.push({ slotId: f.id, name: f.name, currentFeatureId: f.id, featureIds: [f.id] });
    return;
  }
  if (f.kind === 'cut') {
    const target = findTargetSlot(slots, f.targetBodyIds[0]);
    if (target) {
      target.featureIds.push(f.id);
      target.currentFeatureId = f.id;
    }
    return;
  }
  if (f.kind === 'boolean') {
    const target = findTargetSlot(slots, f.targetBodyId);
    if (target) target.featureIds.push(f.id);
    if (!f.keepTools) {
      const toolSet = new Set(f.toolBodyIds);
      for (let i = slots.length - 1; i >= 0; i -= 1) {
        const slot = slots[i];
        if (slot && slot !== target && toolSet.has(slot.currentFeatureId)) {
          slots.splice(i, 1);
        }
      }
    }
  }
}

/**
 * Resolves the distinct solid body slots owned by a `ParametricObjectInstance`.
 * Works purely from document features and attaches real `BodyNode`s or live solids when present.
 */
export function resolveParametricBodySlots(
  doc: ProjectDocument,
  inst: ParametricObjectInstance,
  solids?: readonly OutlinerSolidRef[],
): readonly ParametricBodySlot[] {
  const comp = doc.nodes[inst.componentId];
  const ownedSet = new Set(inst.ownedFeatureIds);
  const bySource = indexBodiesBySourceFeature(doc);
  const active =
    comp?.kind === 'component'
      ? activeFeaturesForComponent(comp.features, comp.rollback).filter(
          (f) => !f.suppressed && ownedSet.has(f.id),
        )
      : [];

  const slots: MutableSlot[] = [];
  for (const f of active) {
    applyParamFeatureToSlots(slots, f);
  }

  const coveredFeatures = new Set<NodeId>();
  const resolved: ParametricBodySlot[] = slots.map((slot) => {
    const directCandidate = doc.nodes[paramBodyRowId(inst.id, slot.slotId)];
    let realBody: BodyNode | undefined =
      directCandidate?.kind === 'body' ? directCandidate : undefined;
    for (const fid of slot.featureIds) {
      coveredFeatures.add(fid);
      realBody ??= bySource.get(fid);
    }
    return {
      rowId: realBody ? realBody.id : paramBodyRowId(inst.id, slot.slotId),
      instanceId: inst.id,
      slotId: slot.slotId,
      name: realBody ? realBody.name : slot.name,
      currentFeatureId: slot.currentFeatureId,
      featureIds: slot.featureIds,
      bodyNodeId: realBody?.id ?? null,
    };
  });

  if (solids) {
    for (const solid of solids) {
      if (!solid.featureId || !ownedSet.has(solid.featureId)) continue;
      if (coveredFeatures.has(solid.featureId)) continue;
      coveredFeatures.add(solid.featureId);
      const directSlotNode = doc.nodes[paramBodyRowId(inst.id, solid.featureId)];
      const realBody =
        (solid.bodyId ? doc.nodes[solid.bodyId] : undefined) ??
        (directSlotNode?.kind === 'body' ? directSlotNode : undefined) ??
        bySource.get(solid.featureId);
      const bodyNode = realBody?.kind === 'body' ? realBody : undefined;
      resolved.push({
        rowId: bodyNode ? bodyNode.id : paramBodyRowId(inst.id, solid.featureId),
        instanceId: inst.id,
        slotId: solid.featureId,
        name: bodyNode ? bodyNode.name : inst.name,
        currentFeatureId: solid.featureId,
        featureIds: [solid.featureId],
        bodyNodeId: bodyNode?.id ?? null,
      });
    }
  }

  return resolved;
}

/** Collects all `NodeId`s (owned planes, sketches, and body nodes) claimed by parametric instances in `doc`. */
export function collectParametricOwnedNodeIds(doc: ProjectDocument): Set<NodeId> {
  const ownedFeatureIds = new Set<NodeId>();
  const ownedNodeIds = new Set<NodeId>();
  for (const inst of doc.parametricObjects ?? []) {
    for (const pid of inst.ownedPlaneIds) ownedNodeIds.add(pid);
    for (const sid of inst.ownedSketchIds) ownedNodeIds.add(sid);
    for (const fid of inst.ownedFeatureIds) ownedFeatureIds.add(fid);
  }
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'body') continue;
    if (
      parseParamBodyRowId(node.id) !== null ||
      (node.sourceFeatureId && ownedFeatureIds.has(node.sourceFeatureId))
    ) {
      ownedNodeIds.add(node.id);
    }
  }
  return ownedNodeIds;
}

/**
 * Resolves non-parametric `BooleanFeature` combos in `componentId` whose target and tool
 * `BodyNode`s exist directly under `componentId`, nesting them under a collapsible `bool:` row.
 */
export function resolveBooleanCombos(
  doc: ProjectDocument,
  componentId: NodeId,
): readonly BooleanComboGroup[] {
  const comp = doc.nodes[componentId];
  if (comp?.kind !== 'component') return [];
  const paramOwned = collectParametricOwnedNodeIds(doc);
  const paramFeatures = new Set<NodeId>();
  for (const inst of doc.parametricObjects ?? []) {
    for (const fid of inst.ownedFeatureIds) paramFeatures.add(fid);
  }

  const bodyByFeature = new Map<NodeId, BodyNode>();
  for (const childId of comp.childIds) {
    const child = doc.nodes[childId];
    if (child?.kind === 'body' && child.sourceFeatureId && !paramOwned.has(child.id)) {
      bodyByFeature.set(child.sourceFeatureId, child);
    }
  }

  const combos: BooleanComboGroup[] = [];
  const claimedByTarget = new Map<NodeId, number>();
  const active = activeFeaturesForComponent(comp.features, comp.rollback);
  for (const feat of active) {
    if (feat.kind !== 'boolean' || feat.suppressed || paramFeatures.has(feat.id)) continue;
    const targetBody = bodyByFeature.get(feat.targetBodyId);
    if (!targetBody) continue;
    const childIds: NodeId[] = [];
    const prevIdx = claimedByTarget.get(targetBody.id);
    if (prevIdx !== undefined) {
      const prev = combos[prevIdx];
      if (prev) {
        for (const id of prev.childBodyNodeIds) {
          if (!childIds.includes(id)) childIds.push(id);
        }
      }
    } else {
      childIds.push(targetBody.id);
    }
    for (const toolFid of feat.toolBodyIds) {
      const toolBody = bodyByFeature.get(toolFid);
      if (toolBody && !childIds.includes(toolBody.id)) {
        childIds.push(toolBody.id);
      }
    }
    if (childIds.length < 2) continue;
    const group: BooleanComboGroup = {
      rowId: boolGroupRowId(feat.id),
      featureId: feat.id,
      componentId,
      name: feat.name,
      operation: feat.operation,
      targetFeatureId: feat.targetBodyId,
      childBodyNodeIds: childIds,
    };
    if (prevIdx !== undefined) {
      combos[prevIdx] = group;
    } else {
      claimedByTarget.set(targetBody.id, combos.length);
      combos.push(group);
    }
  }
  return combos;
}

/**
 * Returns all combo/group/container `NodeId`s that should start collapsed by default
 * on creation or file load (parametric combos, boolean combos, folders, sub-components).
 */
export function collectDefaultCollapsedComboIds(
  doc: ProjectDocument,
  solids?: readonly OutlinerSolidRef[],
): Set<NodeId> {
  const collapsed = new Set<NodeId>();
  for (const inst of doc.parametricObjects ?? []) {
    const slots = resolveParametricBodySlots(doc, inst, solids);
    const hasChildren =
      slots.length > 0 || inst.ownedSketchIds.length > 0 || inst.ownedPlaneIds.length > 0;
    if (hasChildren) {
      collapsed.add(paramGroupRowId(inst.id));
    }
  }
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'component') {
      for (const combo of resolveBooleanCombos(doc, node.id)) {
        collapsed.add(combo.rowId);
      }
      if (node.id !== doc.activeComponentId && node.childIds.length > 0) {
        collapsed.add(node.id);
      }
    } else if (node.kind === 'folder' && node.role !== 'images' && node.childIds.length > 0) {
      collapsed.add(node.id);
    } else if (
      node.kind === 'assembly' &&
      node.id !== doc.rootAssemblyId &&
      node.childIds.length > 0
    ) {
      collapsed.add(node.id);
    }
  }
  return collapsed;
}

/** Builds a parent lookup covering document nodes plus synthetic parametric & boolean combo rows. */
export function collectOutlinerParentMap(
  doc: ProjectDocument,
  solids?: readonly OutlinerSolidRef[],
): Map<NodeId, NodeId | null> {
  const map = new Map<NodeId, NodeId | null>();
  for (const node of Object.values(doc.nodes)) {
    map.set(node.id, node.parentId);
  }
  for (const inst of doc.parametricObjects ?? []) {
    const groupId = paramGroupRowId(inst.id);
    map.set(groupId, inst.componentId);
    for (const slot of resolveParametricBodySlots(doc, inst, solids)) {
      map.set(slot.rowId, groupId);
    }
    for (const sid of inst.ownedSketchIds) {
      if (doc.nodes[sid]) map.set(sid, groupId);
    }
    for (const pid of inst.ownedPlaneIds) {
      if (doc.nodes[pid]) map.set(pid, groupId);
    }
  }
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'component') continue;
    for (const combo of resolveBooleanCombos(doc, node.id)) {
      map.set(combo.rowId, node.id);
      for (const childId of combo.childBodyNodeIds) {
        map.set(childId, combo.rowId);
      }
    }
  }
  return map;
}

/**
 * Collects all descendant body node IDs and feature IDs belonging to a container or combo row
 * (`param:*`, `bool:*`, `folder`, `component`, or `assembly`).
 */
export function collectContainerSolidTargets(
  doc: ProjectDocument,
  containerId: NodeId,
  solids?: readonly OutlinerSolidRef[],
): { readonly bodyNodeIds: Set<NodeId>; readonly featureIds: Set<NodeId> } {
  const bodyNodeIds = new Set<NodeId>();
  const featureIds = new Set<NodeId>();

  const paramId = parseParamGroupRowId(containerId);
  if (paramId !== null) {
    const inst = (doc.parametricObjects ?? []).find((item) => item.id === paramId);
    if (inst) {
      for (const slot of resolveParametricBodySlots(doc, inst, solids)) {
        if (slot.bodyNodeId) bodyNodeIds.add(slot.bodyNodeId);
        for (const fid of slot.featureIds) featureIds.add(fid);
      }
    }
    return { bodyNodeIds, featureIds };
  }

  const boolId = parseBoolGroupRowId(containerId);
  if (boolId !== null) {
    for (const node of Object.values(doc.nodes)) {
      if (node.kind !== 'component') continue;
      const combo = resolveBooleanCombos(doc, node.id).find((c) => c.featureId === boolId);
      if (combo) {
        featureIds.add(combo.targetFeatureId);
        featureIds.add(combo.featureId);
        for (const childId of combo.childBodyNodeIds) bodyNodeIds.add(childId);
        break;
      }
    }
    return { bodyNodeIds, featureIds };
  }

  const stack: NodeId[] = [containerId];
  const visited = new Set<NodeId>();
  while (stack.length > 0) {
    const cur = stack.pop();
    if (!cur || visited.has(cur)) continue;
    visited.add(cur);
    const node = doc.nodes[cur];
    if (!node) continue;
    if (node.kind === 'body') {
      bodyNodeIds.add(node.id);
      if (node.sourceFeatureId) featureIds.add(node.sourceFeatureId);
      continue;
    }
    if (node.kind === 'component') {
      for (const inst of doc.parametricObjects ?? []) {
        if (inst.componentId === node.id) {
          for (const fid of inst.ownedFeatureIds) featureIds.add(fid);
        }
      }
    }
    if (isContainerNode(node)) {
      for (const childId of node.childIds) stack.push(childId);
    }
  }
  return { bodyNodeIds, featureIds };
}

function nextTargetFeatureOrBodyId(feat: Feature): NodeId | null {
  if (feat.kind === 'boolean') return feat.targetBodyId;
  if (feat.kind === 'cut') return feat.targetBodyIds[0] ?? null;
  if (
    feat.kind === 'extrude' ||
    feat.kind === 'revolve' ||
    feat.kind === 'sweep' ||
    feat.kind === 'loft'
  ) {
    return feat.targetBodyIds?.[0] ?? null;
  }
  if (feat.kind === 'hole') return feat.targetBodyId ?? feat.face.featureId;
  if (feat.kind === 'fillet') return feat.edges[0]?.featureId ?? null;
  if (feat.kind === 'move') return feat.targetIds[0] ?? null;
  if (
    feat.kind === 'split' ||
    feat.kind === 'linear-pattern' ||
    feat.kind === 'shell' ||
    feat.kind === 'draft' ||
    feat.kind === 'direct-edit' ||
    feat.kind === 'circular-pattern' ||
    feat.kind === 'mirror-body'
  ) {
    return feat.bodyId;
  }
  return null;
}

/** Finds the modifying feature's root target `BodyNode` ID via component feature lineage. */
export function findBodyIdByFeatureLineage(doc: ProjectDocument, featureId: NodeId): NodeId | null {
  const directNode = doc.nodes[featureId];
  if (directNode?.kind === 'body') return directNode.id;

  const bySource = indexBodiesBySourceFeature(doc);
  const direct = bySource.get(featureId);
  if (direct) return direct.id;

  const visited = new Set<NodeId>();
  let cur: NodeId | null = featureId;
  while (cur && !visited.has(cur)) {
    visited.add(cur);
    const nodeById = doc.nodes[cur];
    if (nodeById?.kind === 'body') return nodeById.id;
    const body = bySource.get(cur);
    if (body) return body.id;

    let nextTarget: NodeId | null = null;
    for (const node of Object.values(doc.nodes)) {
      if (node.kind !== 'component') continue;
      const feat = node.features.find((f) => f.id === cur);
      if (!feat) continue;
      nextTarget = nextTargetFeatureOrBodyId(feat);
      break;
    }
    cur = nextTarget;
  }
  return null;
}

/** Finds the `ParametricBodySlot` owning `featureId` in `doc`, or `null` if non-parametric. */
export function findParametricSlotForFeature(
  doc: ProjectDocument,
  featureId: NodeId,
  solids?: readonly OutlinerSolidRef[],
): ParametricBodySlot | null {
  for (const inst of doc.parametricObjects ?? []) {
    if (!inst.ownedFeatureIds.includes(featureId)) continue;
    const slots = resolveParametricBodySlots(doc, inst, solids);
    const match =
      slots.find((s) => s.currentFeatureId === featureId) ??
      slots.find((s) => s.featureIds.includes(featureId));
    if (match) return match;
  }
  return null;
}

/**
 * Checks whether `rowId` represents a valid document node or active synthetic Outliner row
 * (`param:*`, `param-body:*`, `bool:*`).
 */
export function isValidOutlinerRowId(
  doc: ProjectDocument,
  rowId: NodeId,
  solids?: readonly OutlinerSolidRef[],
): boolean {
  if (doc.nodes[rowId]) return true;
  return collectOutlinerParentMap(doc, solids).has(rowId);
}
