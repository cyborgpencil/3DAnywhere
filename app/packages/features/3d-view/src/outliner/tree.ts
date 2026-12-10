import { isContainerNode, type DocumentNode, type NodeId, type ProjectDocument } from '@3da/core';
import { modeViewTag, type ModeView, type ModeViewTag } from './modeView';
import { isNodeShown, isParentHidden, isSketchConsumed } from './visibility';

export type OutlinerConstraintRow = {
  readonly id: NodeId;
  readonly label: string;
};

export type OutlinerFilter = 'all' | 'bodies' | 'sketches' | 'construct' | 'hidden';

export type OutlinerRow = {
  readonly id: NodeId;
  readonly name: string;
  readonly kind: DocumentNode['kind'];
  readonly role?: 'images' | undefined;
  readonly depth: number;
  readonly visible: boolean;
  readonly ownVisible: boolean;
  readonly hiddenByParent: boolean;
  readonly locked: boolean;
  readonly parentId: NodeId | null;
  readonly hasChildren: boolean;
  readonly collapsed: boolean;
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
      return row.kind === 'body';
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

function walkRows(
  doc: ProjectDocument,
  parentId: NodeId,
  depth: number,
  rows: OutlinerRow[],
  view: ModeView | undefined,
  autoExpand: boolean,
  collapsedIds?: ReadonlySet<NodeId>,
): void {
  const parent = doc.nodes[parentId];
  if (!parent || !isContainerNode(parent)) {
    return;
  }
  const siblingCount = parent.childIds.length;
  for (let idx = 0; idx < siblingCount; idx++) {
    const childId = parent.childIds[idx];
    if (childId === undefined) continue;
    const node = doc.nodes[childId];
    if (!node) {
      continue;
    }
    const isImagesFolder = node.kind === 'folder' && node.role === 'images';
    const isImage = node.kind === 'image';
    const hiddenByParent = isParentHidden(doc, node.id);
    const visible = isNodeShown(doc, node.id);
    const statusTag = hiddenByParent
      ? { text: 'overridden', tone: 'muted' as const }
      : node.kind === 'sketch' && !node.visible && isSketchConsumed(doc, node.id)
        ? { text: 'used · hidden', tone: 'muted' as const }
        : (scanStatusTag(node) ?? planeStatusTag(doc, node));
    const canReparent = !node.locked && node.parentId !== null && !isImagesFolder && !isImage;
    const canReorder = !node.locked && node.parentId !== null && !isImagesFolder && !isImage;
    const hasChildren = isContainerNode(node) && node.childIds.length > 0;
    const collapsed = hasChildren && !autoExpand && Boolean(collapsedIds?.has(node.id));
    rows.push({
      id: node.id,
      name: node.name,
      kind: node.kind,
      ...(isImagesFolder ? { role: 'images' as const } : {}),
      depth,
      visible,
      ownVisible: node.visible,
      hiddenByParent,
      locked: node.locked,
      parentId: node.parentId,
      hasChildren,
      collapsed,
      canMoveUp: canReorder && idx > 0,
      canMoveDown: canReorder && idx < siblingCount - 1,
      canDuplicate: DUPLICATABLE.has(node.kind) && !node.locked && !isImagesFolder,
      canDelete: canDeleteNode(doc, node),
      canReparent,
      ...(node.kind === 'component'
        ? { isActiveComponent: node.id === doc.activeComponentId }
        : {}),
      ...(canReparent ? { moveTargets: listMoveTargetContainers(doc, node) } : {}),
      constraints: constraintRows(node),
      ...(statusTag ? { statusTag } : {}),
      modeTag: modeViewTag(doc, node.id, view),
    });
    if (isContainerNode(node) && !collapsed) {
      walkRows(doc, node.id, depth + 1, rows, view, autoExpand, collapsedIds);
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
): readonly OutlinerRow[] {
  const query = search.trim().toLowerCase();
  const autoExpand = query.length > 0 || filter !== 'all';
  const rows: OutlinerRow[] = [];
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
      walkRows(doc, root.id, 1, rows, view, autoExpand, collapsedIds);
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
