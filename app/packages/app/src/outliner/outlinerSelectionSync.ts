import type { BodyNode, NodeId, ProjectDocument } from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import {
  collectContainerSolidTargets,
  collectOutlinerParentMap,
  featureBodyRowId,
  findBodyIdByFeatureLineage,
  isNodeShown,
  parseBoolGroupRowId,
  parseFeatureBodyRowId,
  parseParamBodyRowId,
  parseParamGroupRowId,
  parseSolidBodyRowId,
  resolveBooleanCombos,
  resolveParametricBodySlots,
  solidBodyRowId,
} from '../../../features/3d-view/src/outliner';

export type ResolveViewportSelectionInput = {
  readonly doc: ProjectDocument;
  readonly solids: readonly WorldSolidMesh[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly pickedSketchIds?: ReadonlySet<string> | undefined;
  readonly sketchEntityIds?: readonly string[] | undefined;
};

function findBodyBySourceFeatureId(doc: ProjectDocument, featureId: string): BodyNode | undefined {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body' && node.sourceFeatureId === featureId) {
      return node;
    }
  }
  return undefined;
}

function findParametricSlotRowId(
  doc: ProjectDocument,
  solids: readonly WorldSolidMesh[],
  featureId: NodeId,
): NodeId | null {
  for (const inst of doc.parametricObjects ?? []) {
    if (!inst.ownedFeatureIds.includes(featureId)) continue;
    const slots = resolveParametricBodySlots(doc, inst, solids);
    const match = slots.find(
      (s) => s.currentFeatureId === featureId || s.featureIds.includes(featureId),
    );
    if (match) return match.rowId;
  }
  return null;
}

function resolveBodyIdFromRef(
  doc: ProjectDocument,
  solids: readonly WorldSolidMesh[],
  ref: ModelSelectionRef,
): NodeId | null {
  const solid = solids.find((item) => item.handleId === ref.handleId);
  if (solid?.featureId) {
    const paramRowId = findParametricSlotRowId(doc, solids, solid.featureId);
    if (paramRowId) return paramRowId;
  }
  if (solid?.bodyId && doc.nodes[solid.bodyId]?.kind === 'body') {
    return solid.bodyId;
  }
  if (solid?.featureId) {
    const byFeature = findBodyBySourceFeatureId(doc, solid.featureId);
    if (byFeature) return byFeature.id;
    const byLineage = findBodyIdByFeatureLineage(doc, solid.featureId);
    if (byLineage) return byLineage;
  }
  if (ref.handleId.startsWith('mesh:')) {
    const meshBodyId = ref.handleId.slice(5);
    if (doc.nodes[meshBodyId]?.kind === 'body') return meshBodyId;
  }
  if (ref.kind === 'body' && doc.nodes[ref.handleId]?.kind === 'body') {
    return ref.handleId;
  }
  const byFeature =
    findBodyBySourceFeatureId(doc, ref.handleId)?.id ??
    findBodyIdByFeatureLineage(doc, ref.handleId);
  if (byFeature) return byFeature;
  if (solid) {
    return solid.featureId ? featureBodyRowId(solid.featureId) : solidBodyRowId(solid.handleId);
  }
  return null;
}

/**
 * Resolves viewport selection (`selectedSolids`, picked ghost sketches, and active sketch
 * entities) into deduplicated Outliner row IDs in selection order.
 */
export function resolveViewportSelectedOutlinerIds(input: ResolveViewportSelectionInput): NodeId[] {
  const { doc, solids, selectedSolids, pickedSketchIds, sketchEntityIds } = input;
  const parentMap = collectOutlinerParentMap(doc, solids);
  const result: NodeId[] = [];
  const seen = new Set<NodeId>();
  const add = (id: NodeId | null | undefined): void => {
    if (!id || seen.has(id)) return;
    if (!doc.nodes[id] && !parentMap.has(id)) return;
    seen.add(id);
    result.push(id);
  };

  for (const ref of selectedSolids) {
    if (ref.kind === 'sketch') {
      const sketchId =
        ref.sketchId ?? (ref.handleId.startsWith('sketch:') ? ref.handleId.slice(7) : null);
      if (sketchId && doc.nodes[sketchId]?.kind === 'sketch') {
        add(sketchId);
      }
      continue;
    }
    add(resolveBodyIdFromRef(doc, solids, ref));
  }

  if (pickedSketchIds) {
    for (const sketchId of pickedSketchIds) {
      if (doc.nodes[sketchId]?.kind === 'sketch') {
        add(sketchId);
      }
    }
  }

  if (
    doc.activeSketchId &&
    sketchEntityIds &&
    sketchEntityIds.length > 0 &&
    doc.nodes[doc.activeSketchId]?.kind === 'sketch'
  ) {
    add(doc.activeSketchId);
  }

  return result;
}

/** Finds the renderable `WorldSolidMesh` corresponding to an Outliner `BodyNode`. */
export function findSolidForOutlinerBody(
  doc: ProjectDocument,
  solids: readonly WorldSolidMesh[],
  bodyId: NodeId,
): WorldSolidMesh | undefined {
  const node = doc.nodes[bodyId];
  if (node?.kind !== 'body') return undefined;
  return (
    solids.find((item) => item.bodyId === bodyId) ??
    (node.sourceFeatureId
      ? solids.find((item) => item.featureId === node.sourceFeatureId)
      : undefined) ??
    solids.find((item) => item.handleId === `mesh:${bodyId}` || item.handleId === bodyId) ??
    solids.find(
      (item) =>
        item.featureId !== null && findBodyIdByFeatureLineage(doc, item.featureId) === bodyId,
    )
  );
}

function findSpecialOutlinerRowSolids(
  doc: ProjectDocument,
  solids: readonly WorldSolidMesh[],
  rowId: NodeId,
): WorldSolidMesh[] | null {
  const paramGroupId = parseParamGroupRowId(rowId);
  if (paramGroupId !== null) {
    const inst = (doc.parametricObjects ?? []).find((item) => item.id === paramGroupId);
    if (!inst) return [];
    const owned = new Set(inst.ownedFeatureIds);
    return solids.filter((s) => s.featureId !== null && owned.has(s.featureId));
  }
  const paramSlot = parseParamBodyRowId(rowId);
  if (paramSlot !== null) {
    const inst = (doc.parametricObjects ?? []).find((item) => item.id === paramSlot.instanceId);
    if (!inst) return [];
    const slot = resolveParametricBodySlots(doc, inst, solids).find(
      (item) => item.slotId === paramSlot.slotId,
    );
    if (!slot) return [];
    const fids = new Set(slot.featureIds);
    return solids.filter(
      (s) =>
        s.featureId !== null && (s.featureId === slot.currentFeatureId || fids.has(s.featureId)),
    );
  }
  const boolFeatId = parseBoolGroupRowId(rowId);
  if (boolFeatId !== null) {
    for (const node of Object.values(doc.nodes)) {
      if (node.kind !== 'component') continue;
      const combo = resolveBooleanCombos(doc, node.id).find((c) => c.featureId === boolFeatId);
      if (!combo) continue;
      const childBodySet = new Set(combo.childBodyNodeIds);
      return solids.filter(
        (s) =>
          (s.bodyId && childBodySet.has(s.bodyId)) ||
          s.featureId === combo.targetFeatureId ||
          s.featureId === combo.featureId ||
          (s.featureId !== null &&
            (() => {
              const bid = findBodyIdByFeatureLineage(doc, s.featureId);
              return bid !== null && childBodySet.has(bid);
            })()),
      );
    }
    return [];
  }
  const featBodyId = parseFeatureBodyRowId(rowId);
  if (featBodyId !== null) {
    return solids.filter(
      (s) =>
        s.featureId === featBodyId ||
        (s.featureId !== null && findBodyIdByFeatureLineage(doc, s.featureId) === featBodyId),
    );
  }
  const solidBodyId = parseSolidBodyRowId(rowId);
  return solidBodyId !== null ? solids.filter((s) => s.handleId === solidBodyId) : null;
}

/** Finds all renderable `WorldSolidMesh` items belonging to any Outliner row (body, parametric, boolean, or container). */
export function findSolidsForOutlinerRow(
  doc: ProjectDocument,
  solids: readonly WorldSolidMesh[],
  rowId: NodeId,
): WorldSolidMesh[] {
  const special = findSpecialOutlinerRowSolids(doc, solids, rowId);
  if (special !== null) return special;

  const node = doc.nodes[rowId];
  if (!node) return [];
  if (node.kind === 'body') {
    const direct = findSolidForOutlinerBody(doc, solids, rowId);
    if (direct) return [direct];
    const parentId = collectOutlinerParentMap(doc, solids).get(rowId);
    if (parentId) {
      const boolParentId = parseBoolGroupRowId(parentId);
      if (boolParentId !== null) {
        return findSolidsForOutlinerRow(doc, solids, parentId);
      }
    }
    return [];
  }
  if (node.kind === 'assembly' || node.kind === 'component' || node.kind === 'folder') {
    const targets = collectContainerSolidTargets(doc, rowId, solids);
    return solids.filter(
      (s) =>
        (s.bodyId && targets.bodyNodeIds.has(s.bodyId)) ||
        (s.featureId !== null && targets.featureIds.has(s.featureId)) ||
        (s.featureId !== null &&
          (() => {
            const bid = findBodyIdByFeatureLineage(doc, s.featureId);
            return bid !== null && targets.bodyNodeIds.has(bid);
          })()),
    );
  }
  return [];
}

/**
 * Projects selected row IDs onto visible collapsed ancestor rows without auto-expanding them,
 * picking the highest collapsed ancestor when any ancestor is collapsed.
 */
export function projectSelectedIdsToVisibleRows(
  parentMap: ReadonlyMap<NodeId, NodeId | null>,
  collapsedIds: ReadonlySet<NodeId>,
  rawIds: readonly NodeId[],
): NodeId[] {
  const result: NodeId[] = [];
  const seen = new Set<NodeId>();
  for (const rawId of rawIds) {
    let target = rawId;
    let cur: NodeId | null | undefined = parentMap.get(rawId);
    const visited = new Set<NodeId>([rawId]);
    while (cur !== null && cur !== undefined && !visited.has(cur)) {
      visited.add(cur);
      if (collapsedIds.has(cur)) {
        target = cur;
      }
      cur = parentMap.get(cur);
    }
    if (!seen.has(target)) {
      seen.add(target);
      result.push(target);
    }
  }
  return result;
}

/** Collects all ancestor container IDs above `nodeIds` (cycle-safe). */
export function collectAncestorContainerIds(
  doc: ProjectDocument,
  nodeIds: readonly NodeId[],
  solids?: readonly WorldSolidMesh[],
): Set<NodeId> {
  const parentMap = collectOutlinerParentMap(doc, solids);
  const ancestors = new Set<NodeId>();
  for (const startId of nodeIds) {
    const visited = new Set<NodeId>([startId]);
    let cur = parentMap.get(startId) ?? null;
    while (cur !== null && !visited.has(cur)) {
      visited.add(cur);
      if (!doc.nodes[cur] && !parentMap.has(cur)) break;
      ancestors.add(cur);
      cur = parentMap.get(cur) ?? null;
    }
  }
  return ancestors;
}

export type ExpandedOutlinerSelection = {
  /** All selected row IDs including descendant rows inside any selected group/container. */
  readonly expandedRowIds: readonly NodeId[];
  /** Visible solid meshes that should get the orange outline in the scene. */
  readonly visibleSolids: readonly WorldSolidMesh[];
  /** Hidden solid meshes that should get a persistent dashed orange ghost outline without unhiding. */
  readonly hiddenSolids: readonly WorldSolidMesh[];
  /** Visible non-active sketches inside the selection (selectable as ghost/orange sketches in Part). */
  readonly visibleSketchIds: readonly NodeId[];
  /** Hidden sketches inside the selection that should render with a persistent orange ghost outline. */
  readonly hiddenSketchIds: readonly NodeId[];
  /** Visible non-base construction items (planes, axes, points) in the selection. */
  readonly visibleConstructIds: readonly NodeId[];
  /** Hidden construction items (planes, axes, points) in the selection for ghost outlines. */
  readonly hiddenConstructIds: readonly NodeId[];
  /** Visible reference images in the selection (highlighted in viewport / 2D sketch). */
  readonly visibleImageIds: readonly NodeId[];
  /** Hidden reference images in the selection for persistent dashed orange ghost outlines. */
  readonly hiddenImageIds: readonly NodeId[];
  /** Outliner row IDs representing hidden selected objects (used for row Ghost badges/styling). */
  readonly hiddenRowIds: readonly NodeId[];
  /** Individual object node IDs (bodies, sketches, planes, axes, points, images) for Look-At averaging. */
  readonly lookAtNodeIds: readonly NodeId[];
};

function isGroupRowId(doc: ProjectDocument, rowId: NodeId): boolean {
  if (parseParamGroupRowId(rowId) !== null || parseBoolGroupRowId(rowId) !== null) return true;
  const node = doc.nodes[rowId];
  return node?.kind === 'assembly' || node?.kind === 'component' || node?.kind === 'folder';
}

function addSolidsFromRow(args: {
  readonly doc: ProjectDocument;
  readonly allSolids: readonly WorldSolidMesh[];
  readonly visibleHandles: ReadonlySet<string>;
  readonly rowId: NodeId;
  readonly visibleOut: WorldSolidMesh[];
  readonly hiddenOut: WorldSolidMesh[];
  readonly seenHandles: Set<string>;
}): boolean {
  const matched = findSolidsForOutlinerRow(args.doc, args.allSolids, args.rowId);
  let anyHidden = false;
  for (const solid of matched) {
    if (!args.visibleHandles.has(solid.handleId)) anyHidden = true;
    if (args.seenHandles.has(solid.handleId)) continue;
    args.seenHandles.add(solid.handleId);
    if (args.visibleHandles.has(solid.handleId)) args.visibleOut.push(solid);
    else args.hiddenOut.push(solid);
  }
  return anyHidden;
}

function buildExpandedRowList(
  doc: ProjectDocument,
  parentMap: ReadonlyMap<NodeId, NodeId | null>,
  rowIds: readonly NodeId[],
): NodeId[] {
  const childrenMap = new Map<NodeId, NodeId[]>();
  for (const [id, parentId] of parentMap) {
    if (!parentId) continue;
    let list = childrenMap.get(parentId);
    if (!list) {
      list = [];
      childrenMap.set(parentId, list);
    }
    list.push(id);
  }
  const expandedRowIds: NodeId[] = [];
  const seen = new Set<NodeId>();
  const stack = [...rowIds].reverse();
  while (stack.length > 0) {
    const cur = stack.pop();
    if (!cur || seen.has(cur)) continue;
    if (!doc.nodes[cur] && !parentMap.has(cur)) continue;
    seen.add(cur);
    expandedRowIds.push(cur);
    const kids = childrenMap.get(cur);
    if (!kids) continue;
    for (let i = kids.length - 1; i >= 0; i -= 1) {
      const kid = kids[i];
      if (kid) stack.push(kid);
    }
  }
  return expandedRowIds;
}

type TargetAccumulators = {
  readonly doc: ProjectDocument;
  readonly allSolids: readonly WorldSolidMesh[];
  readonly visibleHandles: ReadonlySet<string>;
  readonly seenHandles: Set<string>;
  readonly visibleSolids: WorldSolidMesh[];
  readonly hiddenSolids: WorldSolidMesh[];
  readonly visibleSketchIds: NodeId[];
  readonly hiddenSketchIds: NodeId[];
  readonly visibleConstructIds: NodeId[];
  readonly hiddenConstructIds: NodeId[];
  readonly visibleImageIds: NodeId[];
  readonly hiddenImageIds: NodeId[];
  readonly hiddenRowIds: NodeId[];
  readonly lookAtNodeIds: NodeId[];
  readonly seenLookAt: Set<NodeId>;
  readonly seenHiddenRow: Set<NodeId>;
};

function markHidden(acc: TargetAccumulators, rowId: NodeId): void {
  if (acc.seenHiddenRow.has(rowId)) return;
  acc.seenHiddenRow.add(rowId);
  acc.hiddenRowIds.push(rowId);
}

function pushLookAtNode(acc: TargetAccumulators, id: NodeId): void {
  if (acc.seenLookAt.has(id)) return;
  acc.seenLookAt.add(id);
  acc.lookAtNodeIds.push(id);
}

function collectExpandedRowTarget(acc: TargetAccumulators, rowId: NodeId): void {
  const { doc } = acc;
  if (isGroupRowId(doc, rowId)) {
    if (parseBoolGroupRowId(rowId) !== null || parseParamGroupRowId(rowId) !== null) {
      const hadHidden = addSolidsFromRow({
        doc,
        allSolids: acc.allSolids,
        visibleHandles: acc.visibleHandles,
        rowId,
        visibleOut: acc.visibleSolids,
        hiddenOut: acc.hiddenSolids,
        seenHandles: acc.seenHandles,
      });
      if (hadHidden) markHidden(acc, rowId);
    }
    return;
  }
  const node = doc.nodes[rowId];
  if (node?.kind === 'sketch') {
    pushLookAtNode(acc, node.id);
    if (isNodeShown(doc, node.id)) acc.visibleSketchIds.push(node.id);
    else {
      acc.hiddenSketchIds.push(node.id);
      markHidden(acc, rowId);
    }
    return;
  }
  if (node?.kind === 'plane' || node?.kind === 'axis' || node?.kind === 'point') {
    pushLookAtNode(acc, node.id);
    if (node.kind === 'plane' && node.source.kind === 'base') return;
    if (isNodeShown(doc, node.id)) acc.visibleConstructIds.push(node.id);
    else {
      acc.hiddenConstructIds.push(node.id);
      markHidden(acc, rowId);
    }
    return;
  }
  if (node?.kind === 'image') {
    pushLookAtNode(acc, node.id);
    if (isNodeShown(doc, node.id)) acc.visibleImageIds.push(node.id);
    else {
      acc.hiddenImageIds.push(node.id);
      markHidden(acc, rowId);
    }
    return;
  }
  const hadHidden = addSolidsFromRow({
    doc,
    allSolids: acc.allSolids,
    visibleHandles: acc.visibleHandles,
    rowId,
    visibleOut: acc.visibleSolids,
    hiddenOut: acc.hiddenSolids,
    seenHandles: acc.seenHandles,
  });
  if (node?.kind === 'body') {
    pushLookAtNode(acc, node.id);
    if (!isNodeShown(doc, node.id) || hadHidden) markHidden(acc, rowId);
  } else if (hadHidden) {
    markHidden(acc, rowId);
  }
}

/**
 * Expands Outliner row selections (including groups/folders/components/parametric/boolean combos)
 * into every constituent object, separating visible objects from hidden objects (persistent ghost outlines).
 */
export function expandOutlinerRowTargets(
  doc: ProjectDocument,
  allSolids: readonly WorldSolidMesh[],
  visibleSolidsList: readonly WorldSolidMesh[],
  rowIds: readonly NodeId[],
): ExpandedOutlinerSelection {
  const parentMap = collectOutlinerParentMap(doc, allSolids);
  const expandedRowIds = buildExpandedRowList(doc, parentMap, rowIds);
  const acc: TargetAccumulators = {
    doc,
    allSolids,
    visibleHandles: new Set(visibleSolidsList.map((s) => s.handleId)),
    seenHandles: new Set(),
    visibleSolids: [],
    hiddenSolids: [],
    visibleSketchIds: [],
    hiddenSketchIds: [],
    visibleConstructIds: [],
    hiddenConstructIds: [],
    visibleImageIds: [],
    hiddenImageIds: [],
    hiddenRowIds: [],
    lookAtNodeIds: [],
    seenLookAt: new Set(),
    seenHiddenRow: new Set(),
  };
  for (const rowId of expandedRowIds) collectExpandedRowTarget(acc, rowId);
  return {
    expandedRowIds,
    visibleSolids: acc.visibleSolids,
    hiddenSolids: acc.hiddenSolids,
    visibleSketchIds: acc.visibleSketchIds,
    hiddenSketchIds: acc.hiddenSketchIds,
    visibleConstructIds: acc.visibleConstructIds,
    hiddenConstructIds: acc.hiddenConstructIds,
    visibleImageIds: acc.visibleImageIds,
    hiddenImageIds: acc.hiddenImageIds,
    hiddenRowIds: acc.hiddenRowIds,
    lookAtNodeIds: acc.lookAtNodeIds,
  };
}
