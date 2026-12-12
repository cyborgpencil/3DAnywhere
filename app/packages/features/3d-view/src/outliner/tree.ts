import {
  isContainerNode,
  type BodyNode,
  type DocumentNode,
  type NodeId,
  type ParametricObjectInstance,
  type ProjectDocument,
} from '@3da/core';
import { modeViewTag, type ModeView, type ModeViewTag } from './modeView';
import {
  collectParametricOwnedNodeIds,
  paramGroupRowId,
  resolveBooleanCombos,
  resolveParametricBodySlots,
  type BooleanComboGroup,
  type OutlinerSolidRef,
  type ParametricBodySlot,
} from './parametricTree';
import { isNodeShown, isParentHidden, isSketchConsumed } from './visibility';

export type OutlinerConstraintRow = {
  readonly id: NodeId;
  readonly label: string;
};

export type OutlinerFilter = 'all' | 'bodies' | 'sketches' | 'construct' | 'hidden';

export type OutlinerRow = {
  readonly id: NodeId;
  readonly name: string;
  readonly kind: DocumentNode['kind'] | 'parametric';
  readonly role?: 'images' | undefined;
  readonly depth: number;
  readonly visible: boolean;
  readonly ownVisible: boolean;
  readonly hiddenByParent: boolean;
  readonly locked: boolean;
  readonly parentId: NodeId | null;
  readonly hasChildren: boolean;
  readonly collapsed: boolean;
  readonly isCombo?: boolean | undefined;
  readonly parametricInstanceId?: NodeId | undefined;
  readonly booleanFeatureId?: NodeId | undefined;
  readonly sourceFeatureId?: NodeId | undefined;
  readonly canMoveUp: boolean;
  readonly canMoveDown: boolean;
  readonly canDuplicate: boolean;
  readonly canDelete: boolean;
  readonly canReparent: boolean;
  readonly isActiveComponent?: boolean | undefined;
  readonly moveTargets?: readonly { readonly id: NodeId; readonly name: string }[] | undefined;
  readonly constraints: readonly OutlinerConstraintRow[];
  readonly statusTag?: { readonly text: string; readonly tone: 'warn' | 'muted' } | undefined;
  /** `auto-hidden` / `ghosted` for other-mode objects (sketches in Part, bodies in Sketch). */
  readonly modeTag: ModeViewTag | null;
};

const DUPLICATABLE = new Set(['component', 'folder', 'sketch']);

function canDeleteNode(doc: ProjectDocument, node: DocumentNode): boolean {
  if (node.locked || node.parentId === null) {
    return false;
  }
  if (node.kind === 'folder' && node.role === 'images') {
    return false;
  }
  if (node.kind === 'image') {
    return false;
  }
  if (node.kind !== 'component') {
    return true;
  }
  const remaining = Object.values(doc.nodes).filter(
    (item) => item.kind === 'component' && item.id !== node.id,
  );
  return remaining.length > 0;
}

function constraintRows(node: DocumentNode): readonly OutlinerConstraintRow[] {
  if (node.kind !== 'sketch') {
    return [];
  }
  return Object.values(node.constraints).map((constraint) => ({
    id: constraint.id,
    label: constraint.kind,
  }));
}

function matchesFilter(row: OutlinerRow, filter: OutlinerFilter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'bodies':
      return row.kind === 'body' || row.kind === 'parametric';
    case 'sketches':
      return row.kind === 'sketch';
    case 'construct':
      return row.kind === 'plane' || row.kind === 'axis' || row.kind === 'point';
    case 'hidden':
      return !row.ownVisible || row.hiddenByParent || !row.visible;
  }
}

function matchesSearch(row: OutlinerRow, query: string): boolean {
  if (query.length === 0) {
    return true;
  }
  if (row.name.toLowerCase().includes(query)) {
    return true;
  }
  return row.constraints.some((constraint) => constraint.label.toLowerCase().includes(query));
}

function planeStatusTag(doc: ProjectDocument, node: DocumentNode): OutlinerRow['statusTag'] {
  if (node.kind !== 'plane' || node.source.kind === 'base') return undefined;
  if (node.fixedPlacement) return { text: '⚠ Fixed placement', tone: 'warn' };
  const src = node.source;
  if (src.kind === 'offset') {
    const baseName = src.face
      ? 'selected face'
      : (doc.nodes[src.referencePlaneId ?? '']?.name.replace(/ Plane$/, '') ?? 'plane');
    const sign = src.offsetMm >= 0 ? '+' : '';
    return {
      text: `offset ${sign}${String(Math.round(src.offsetMm * 100) / 100)} mm · ${baseName}`,
      tone: 'muted',
    };
  }
  if (src.kind === 'angle') {
    return { text: `${String(Math.round(src.angleDeg * 10) / 10)}° angle`, tone: 'muted' };
  }
  if (src.kind === 'camera') return { text: 'view plane', tone: 'muted' };
  return undefined;
}

function scanStatusTag(node: DocumentNode): OutlinerRow['statusTag'] {
  if (node.kind !== 'scan') return undefined;
  if (node.reconstructed && node.triangleCount > 0) {
    return { text: `${node.triangleCount.toLocaleString('en-US')} tris`, tone: 'muted' };
  }
  return { text: `${node.pointCount.toLocaleString('en-US')} pts`, tone: 'muted' };
}

function isDescendantContainer(
  doc: ProjectDocument,
  candidateId: NodeId,
  ancestorId: NodeId,
): boolean {
  let cur: NodeId | null = candidateId;
  while (cur !== null) {
    if (cur === ancestorId) return true;
    cur = doc.nodes[cur]?.parentId ?? null;
  }
  return false;
}

/** Valid container destinations for reparenting `node` without creating cycles. */
export function listMoveTargetContainers(
  doc: ProjectDocument,
  node: DocumentNode,
): readonly { readonly id: NodeId; readonly name: string }[] {
  if (node.locked || node.parentId === null) return [];
  const targets: { readonly id: NodeId; readonly name: string }[] = [];
  for (const candidate of Object.values(doc.nodes)) {
    if (!isContainerNode(candidate)) continue;
    if (candidate.kind === 'folder' && candidate.role === 'images') continue;
    if (candidate.id === node.id || candidate.id === node.parentId) continue;
    if (!canReparentKind(node.kind, candidate.kind)) continue;
    if (isDescendantContainer(doc, candidate.id, node.id)) continue;
    targets.push({ id: candidate.id, name: candidate.name });
  }
  return targets;
}

type WalkContext = {
  readonly doc: ProjectDocument;
  readonly view: ModeView | undefined;
  readonly autoExpand: boolean;
  readonly collapsedIds: ReadonlySet<NodeId> | undefined;
  readonly solids: readonly OutlinerSolidRef[] | undefined;
  readonly paramOwnedIds: ReadonlySet<NodeId>;
};

function buildDocumentNodeRow(
  ctx: WalkContext,
  node: DocumentNode,
  depth: number,
  parentIdOverride: NodeId | null,
  idx: number,
  siblingCount: number,
  allowReorder: boolean,
): OutlinerRow {
  const { doc, view, autoExpand, collapsedIds } = ctx;
  const isImagesFolder = node.kind === 'folder' && node.role === 'images';
  const isImage = node.kind === 'image';
  const hiddenByParent = isParentHidden(doc, node.id);
  const visible = isNodeShown(doc, node.id);
  const statusTag = hiddenByParent
    ? { text: 'overridden', tone: 'muted' as const }
    : node.kind === 'sketch' && !node.visible && isSketchConsumed(doc, node.id)
      ? { text: 'used · hidden', tone: 'muted' as const }
      : (scanStatusTag(node) ?? planeStatusTag(doc, node));
  const canReparent =
    allowReorder && !node.locked && node.parentId !== null && !isImagesFolder && !isImage;
  const canReorder =
    allowReorder && !node.locked && node.parentId !== null && !isImagesFolder && !isImage;
  const hasChildren = isContainerNode(node) && node.childIds.length > 0;
  const collapsed = hasChildren && !autoExpand && Boolean(collapsedIds?.has(node.id));
  return {
    id: node.id,
    name: node.name,
    kind: node.kind,
    ...(isImagesFolder ? { role: 'images' as const } : {}),
    depth,
    visible,
    ownVisible: node.visible,
    hiddenByParent,
    locked: node.locked,
    parentId: parentIdOverride,
    hasChildren,
    collapsed,
    canMoveUp: canReorder && idx > 0,
    canMoveDown: canReorder && idx < siblingCount - 1,
    canDuplicate: DUPLICATABLE.has(node.kind) && !node.locked && !isImagesFolder,
    canDelete: allowReorder && canDeleteNode(doc, node),
    canReparent,
    ...(node.kind === 'component' ? { isActiveComponent: node.id === doc.activeComponentId } : {}),
    ...(node.kind === 'body' && node.sourceFeatureId
      ? { sourceFeatureId: node.sourceFeatureId }
      : {}),
    ...(canReparent ? { moveTargets: listMoveTargetContainers(doc, node) } : {}),
    constraints: constraintRows(node),
    ...(statusTag ? { statusTag } : {}),
    modeTag: modeViewTag(doc, node.id, view),
  };
}

function computeParametricGroupVisibility(
  doc: ProjectDocument,
  inst: ParametricObjectInstance,
  slots: readonly ParametricBodySlot[],
): { readonly visible: boolean; readonly ownVisible: boolean; readonly hiddenByParent: boolean } {
  const compShown = isNodeShown(doc, inst.componentId);
  if (slots.length === 0) {
    return { visible: compShown, ownVisible: true, hiddenByParent: !compShown };
  }
  const childNodes = slots.map((slot) =>
    slot.bodyNodeId ? doc.nodes[slot.bodyNodeId] : undefined,
  );
  const anyOwnVisible = childNodes.some((node) => (node ? node.visible : true));
  const anyShown = childNodes.some((node) => (node ? isNodeShown(doc, node.id) : compShown));
  return {
    visible: anyShown,
    ownVisible: anyOwnVisible,
    hiddenByParent: !compShown,
  };
}

function appendParametricGroupRows(
  ctx: WalkContext,
  inst: ParametricObjectInstance,
  depth: number,
  rows: OutlinerRow[],
): void {
  const { doc, autoExpand, collapsedIds, solids } = ctx;
  const slots = resolveParametricBodySlots(doc, inst, solids);
  const groupId = paramGroupRowId(inst.id);
  const childSketches = inst.ownedSketchIds
    .map((sid) => doc.nodes[sid])
    .filter((n): n is DocumentNode => Boolean(n));
  const childPlanes = inst.ownedPlaneIds
    .map((pid) => doc.nodes[pid])
    .filter((n): n is DocumentNode => Boolean(n));
  const hasChildren = slots.length > 0 || childSketches.length > 0 || childPlanes.length > 0;
  const collapsed = hasChildren && !autoExpand && Boolean(collapsedIds?.has(groupId));
  const compShown = isNodeShown(doc, inst.componentId);
  const groupVis = computeParametricGroupVisibility(doc, inst, slots);
  const bodyLabel = slots.length === 1 ? '1 body' : `${String(slots.length)} bodies`;

  rows.push({
    id: groupId,
    name: inst.name,
    kind: 'parametric',
    depth,
    visible: groupVis.visible,
    ownVisible: groupVis.ownVisible,
    hiddenByParent: groupVis.hiddenByParent,
    locked: false,
    parentId: inst.componentId,
    hasChildren,
    collapsed,
    isCombo: true,
    parametricInstanceId: inst.id,
    canMoveUp: false,
    canMoveDown: false,
    canDuplicate: false,
    canDelete: true,
    canReparent: false,
    constraints: [],
    ...(slots.length > 0 ? { statusTag: { text: bodyLabel, tone: 'muted' as const } } : {}),
    modeTag: null,
  });

  if (collapsed) return;

  for (const slot of slots) {
    const realBody = slot.bodyNodeId ? doc.nodes[slot.bodyNodeId] : undefined;
    const bodyShown = realBody ? isNodeShown(doc, realBody.id) : compShown;
    rows.push({
      id: slot.rowId,
      name: slot.name,
      kind: 'body',
      depth: depth + 1,
      visible: bodyShown,
      ownVisible: realBody ? realBody.visible : true,
      hiddenByParent: !compShown,
      locked: realBody ? realBody.locked : false,
      parentId: groupId,
      hasChildren: false,
      collapsed: false,
      parametricInstanceId: inst.id,
      sourceFeatureId: slot.currentFeatureId,
      canMoveUp: false,
      canMoveDown: false,
      canDuplicate: false,
      canDelete: false,
      canReparent: false,
      constraints: [],
      modeTag: realBody ? modeViewTag(doc, realBody.id, ctx.view) : null,
    });
  }
  for (const sk of childSketches) {
    rows.push(buildDocumentNodeRow(ctx, sk, depth + 1, groupId, 0, 1, false));
  }
  for (const pl of childPlanes) {
    rows.push(buildDocumentNodeRow(ctx, pl, depth + 1, groupId, 0, 1, false));
  }
}

function appendBooleanComboRows(
  ctx: WalkContext,
  combo: BooleanComboGroup,
  depth: number,
  rows: OutlinerRow[],
): void {
  const { doc, autoExpand, collapsedIds } = ctx;
  const childNodes = combo.childBodyNodeIds
    .map((id) => doc.nodes[id])
    .filter((n): n is BodyNode => n?.kind === 'body');
  if (childNodes.length === 0) return;
  const targetNode = childNodes[0];
  const hasChildren = childNodes.length > 0;
  const collapsed = hasChildren && !autoExpand && Boolean(collapsedIds?.has(combo.rowId));
  const anyOwnVisible = childNodes.some((child) => child.visible);
  const anyShown = childNodes.some((child) => isNodeShown(doc, child.id));
  rows.push({
    id: combo.rowId,
    name: combo.name,
    kind: 'body',
    depth,
    visible: anyShown,
    ownVisible: anyOwnVisible,
    hiddenByParent: !isNodeShown(doc, combo.componentId),
    locked: false,
    parentId: combo.componentId,
    hasChildren,
    collapsed,
    isCombo: true,
    booleanFeatureId: combo.featureId,
    sourceFeatureId: combo.targetFeatureId,
    canMoveUp: false,
    canMoveDown: false,
    canDuplicate: false,
    canDelete: true,
    canReparent: false,
    constraints: [],
    statusTag: { text: combo.operation, tone: 'muted' },
    modeTag: targetNode ? modeViewTag(doc, targetNode.id, ctx.view) : null,
  });
  if (collapsed) return;
  for (const child of childNodes) {
    rows.push(buildDocumentNodeRow(ctx, child, depth + 1, combo.rowId, 0, 1, false));
  }
}

function walkRows(ctx: WalkContext, parentId: NodeId, depth: number, rows: OutlinerRow[]): void {
  const { doc, paramOwnedIds } = ctx;
  const parent = doc.nodes[parentId];
  if (!parent || !isContainerNode(parent)) {
    return;
  }
  const boolCombos = parent.kind === 'component' ? resolveBooleanCombos(doc, parent.id) : [];
  const boolOwnedIds = new Set<NodeId>();
  for (const combo of boolCombos) {
    for (const bid of combo.childBodyNodeIds) boolOwnedIds.add(bid);
  }

  const siblingCount = parent.childIds.length;
  for (let idx = 0; idx < siblingCount; idx++) {
    const childId = parent.childIds[idx];
    if (childId === undefined) continue;
    if (paramOwnedIds.has(childId) || boolOwnedIds.has(childId)) continue;
    const node = doc.nodes[childId];
    if (!node) continue;
    const row = buildDocumentNodeRow(ctx, node, depth, node.parentId, idx, siblingCount, true);
    rows.push(row);
    if (isContainerNode(node) && !row.collapsed) {
      walkRows(ctx, node.id, depth + 1, rows);
    }
  }

  if (parent.kind === 'component') {
    for (const inst of doc.parametricObjects ?? []) {
      if (inst.componentId === parent.id) {
        appendParametricGroupRows(ctx, inst, depth, rows);
      }
    }
    for (const combo of boolCombos) {
      appendBooleanComboRows(ctx, combo, depth, rows);
    }
  }
}

/** Flattens the document tree for the Outliner, optionally filtered by name search, type chip, and collapse state. */
export function buildOutlinerRows(
  doc: ProjectDocument,
  search = '',
  view?: ModeView,
  filter: OutlinerFilter = 'all',
  collapsedIds?: ReadonlySet<NodeId>,
  solids?: readonly OutlinerSolidRef[],
): readonly OutlinerRow[] {
  const query = search.trim().toLowerCase();
  const autoExpand = query.length > 0 || filter !== 'all';
  const rows: OutlinerRow[] = [];
  const ctx: WalkContext = {
    doc,
    view,
    autoExpand,
    collapsedIds,
    solids,
    paramOwnedIds: collectParametricOwnedNodeIds(doc),
  };
  const root = doc.nodes[doc.rootAssemblyId];
  if (root) {
    const hasChildren = isContainerNode(root) && root.childIds.length > 0;
    const collapsed = hasChildren && !autoExpand && Boolean(collapsedIds?.has(root.id));
    rows.push({
      id: root.id,
      name: root.name,
      kind: root.kind,
      depth: 0,
      visible: root.visible,
      ownVisible: root.visible,
      hiddenByParent: false,
      locked: root.locked,
      parentId: root.parentId,
      hasChildren,
      collapsed,
      canMoveUp: false,
      canMoveDown: false,
      canDuplicate: false,
      canDelete: false,
      canReparent: false,
      constraints: [],
      modeTag: null,
    });
    if (!collapsed) {
      walkRows(ctx, root.id, 1, rows);
    }
  }
  if (!autoExpand) {
    return rows;
  }
  const kept = new Set<NodeId>();
  for (const row of rows) {
    if (matchesSearch(row, query) && matchesFilter(row, filter)) {
      let id: NodeId | null = row.id;
      while (id !== null && !kept.has(id)) {
        kept.add(id);
        id = rows.find((item) => item.id === id)?.parentId ?? null;
      }
    }
  }
  return rows.filter((row) => kept.has(row.id));
}

export function canReparentKind(
  kind: DocumentNode['kind'],
  parentKind: DocumentNode['kind'],
): boolean {
  if (kind === 'folder') {
    return parentKind === 'assembly' || parentKind === 'component' || parentKind === 'folder';
  }
  if (kind === 'component') {
    return parentKind === 'assembly' || parentKind === 'component';
  }
  return (
    (kind === 'body' ||
      kind === 'sketch' ||
      kind === 'plane' ||
      kind === 'axis' ||
      kind === 'point' ||
      kind === 'scan') &&
    (parentKind === 'component' || parentKind === 'folder')
  );
}

export function addTargetId(doc: ProjectDocument, selectedId: NodeId | null): NodeId {
  if (selectedId !== null) {
    const selected = doc.nodes[selectedId];
    if (selected && isContainerNode(selected)) {
      return selected.id;
    }
    if (selected?.parentId !== null && selected?.parentId !== undefined) {
      return selected.parentId;
    }
  }
  return doc.activeComponentId;
}
