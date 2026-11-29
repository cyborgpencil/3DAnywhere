import { isContainerNode, type DocumentNode, type NodeId, type ProjectDocument } from '@3da/core';

export type OutlinerConstraintRow = {
  readonly id: NodeId;
  readonly label: string;
};

export type OutlinerRow = {
  readonly id: NodeId;
  readonly name: string;
  readonly kind: DocumentNode['kind'];
  readonly depth: number;
  readonly visible: boolean;
  readonly locked: boolean;
  readonly parentId: NodeId | null;
  readonly canDuplicate: boolean;
  readonly canDelete: boolean;
  readonly canReparent: boolean;
  readonly constraints: readonly OutlinerConstraintRow[];
};

const DUPLICATABLE = new Set(['component', 'folder', 'sketch']);

export function isNodeShown(doc: ProjectDocument, nodeId: NodeId): boolean {
  let current = doc.nodes[nodeId];
  const seen = new Set<NodeId>();
  while (current) {
    if (!current.visible) {
      return false;
    }
    if (current.parentId === null || seen.has(current.id)) {
      return true;
    }
    seen.add(current.id);
    current = doc.nodes[current.parentId];
  }
  return false;
}

function canDeleteNode(doc: ProjectDocument, node: DocumentNode): boolean {
  if (node.locked || node.parentId === null) {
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

function matchesSearch(row: OutlinerRow, query: string): boolean {
  if (query.length === 0) {
    return true;
  }
  if (row.name.toLowerCase().includes(query)) {
    return true;
  }
  return row.constraints.some((constraint) => constraint.label.toLowerCase().includes(query));
}

function walkRows(
  doc: ProjectDocument,
  parentId: NodeId,
  depth: number,
  rows: OutlinerRow[],
): void {
  const parent = doc.nodes[parentId];
  if (!parent || !isContainerNode(parent)) {
    return;
  }
  for (const childId of parent.childIds) {
    const node = doc.nodes[childId];
    if (!node) {
      continue;
    }
    rows.push({
      id: node.id,
      name: node.name,
      kind: node.kind,
      depth,
      visible: node.visible,
      locked: node.locked,
      parentId: node.parentId,
      canDuplicate: DUPLICATABLE.has(node.kind) && !node.locked,
      canDelete: canDeleteNode(doc, node),
      canReparent: !node.locked && node.parentId !== null,
      constraints: constraintRows(node),
    });
    if (isContainerNode(node)) {
      walkRows(doc, node.id, depth + 1, rows);
    }
  }
}

/** Flattens the document tree for the Outliner, optionally filtered by name search. */
export function buildOutlinerRows(doc: ProjectDocument, search = ''): readonly OutlinerRow[] {
  const rows: OutlinerRow[] = [];
  const root = doc.nodes[doc.rootAssemblyId];
  if (root) {
    rows.push({
      id: root.id,
      name: root.name,
      kind: root.kind,
      depth: 0,
      visible: root.visible,
      locked: root.locked,
      parentId: root.parentId,
      canDuplicate: false,
      canDelete: false,
      canReparent: false,
      constraints: [],
    });
    walkRows(doc, root.id, 1, rows);
  }
  const query = search.trim().toLowerCase();
  if (query.length === 0) {
    return rows;
  }
  const kept = new Set<NodeId>();
  for (const row of rows) {
    if (matchesSearch(row, query)) {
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
    (kind === 'body' || kind === 'sketch' || kind === 'plane' || kind === 'axis') &&
    parentKind === 'component'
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
