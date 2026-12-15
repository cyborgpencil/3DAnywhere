import {
  isContainerNode,
  isDrawNodeEffectivelyLocked,
  is3DSketch,
  type DocumentNode,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { OutlinerRow } from './tree';

export function planeStatusTag(doc: ProjectDocument, node: DocumentNode): OutlinerRow['statusTag'] {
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

export function sketch3dStatusTag(node: DocumentNode): OutlinerRow['statusTag'] {
  return is3DSketch(node) ? { text: '3D', tone: 'muted' } : undefined;
}

export function scanStatusTag(node: DocumentNode): OutlinerRow['statusTag'] {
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

export function drawNodeStatusTag(
  doc: ProjectDocument,
  node: DocumentNode,
  hiddenByParent: boolean,
): OutlinerRow['statusTag'] {
  if (hiddenByParent) return { text: 'overridden', tone: 'muted' };
  if (node.kind === 'draw-layer') return { text: node.intent, tone: 'muted' };
  if (!node.locked && isDrawNodeEffectivelyLocked(doc, node.id)) {
    return { text: 'layer locked', tone: 'muted' };
  }
  return undefined;
}

export function canReparentKind(
  kind: DocumentNode['kind'],
  parentKind: DocumentNode['kind'],
  parentRole?: 'images' | '2d',
): boolean {
  if (parentKind === 'folder' && parentRole === 'images') {
    return false;
  }
  if (
    parentKind === 'draw-layer' ||
    parentKind === 'svg-document' ||
    (parentKind === 'folder' && parentRole === '2d')
  ) {
    return (
      kind === 'sketch' ||
      (parentRole === '2d' && (kind === 'draw-layer' || kind === 'svg-document'))
    );
  }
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

/** Valid container destinations for reparenting `node` without creating cycles. */
export function listMoveTargetContainers(
  doc: ProjectDocument,
  node: DocumentNode,
): readonly { readonly id: NodeId; readonly name: string }[] {
  if (node.locked || node.parentId === null) return [];
  const targets: { readonly id: NodeId; readonly name: string }[] = [];
  for (const candidate of Object.values(doc.nodes)) {
    if (!isContainerNode(candidate)) continue;
    const candidateRole = candidate.kind === 'folder' ? candidate.role : undefined;
    if (candidateRole === 'images') continue;
    if (isDrawNodeEffectivelyLocked(doc, candidate.id)) continue;
    if (candidate.id === node.id || candidate.id === node.parentId) continue;
    if (!canReparentKind(node.kind, candidate.kind, candidateRole)) continue;
    if (isDescendantContainer(doc, candidate.id, node.id)) continue;
    targets.push({ id: candidate.id, name: candidate.name });
  }
  return targets;
}
