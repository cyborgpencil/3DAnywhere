import type { DocumentNode, ModeId, ModeObjectKind, NodeId, ProjectDocument } from '@3da/core';
import { isNodeShown } from './visibility';

/** Work modes tracked for outliner auto-hide and ghosting (Chunk 0 mode framework). */
export type ModeViewMode = ModeId;

/** Which other-mode objects the user turned back on with the Outliner eye (session only). */
export type ModeView = {
  readonly mode: ModeViewMode;
  readonly shown: ReadonlySet<NodeId>;
};

export type ModeViewTag = 'auto-hidden' | 'ghosted';

const MODE_GHOSTABLE_NODE_KINDS: Readonly<
  Partial<Record<ModeViewMode, readonly ModeObjectKind[]>>
> = {
  sketch: ['body'],
  part: ['sketch'],
  materials: ['sketch'],
  mesh: ['body', 'sketch'],
  svg: ['body'],
  scan: ['body', 'sketch'],
  cam: ['sketch'],
  motion: ['sketch'],
};

/** The primary node kind hidden by `mode` (Part hides sketches, Sketch hides bodies). */
export function otherModeKind(mode: ModeViewMode): ModeObjectKind {
  return MODE_GHOSTABLE_NODE_KINDS[mode]?.[0] ?? 'sketch';
}

export function isOtherModeNode(node: DocumentNode | undefined, mode: ModeViewMode): boolean {
  if (!node) return false;
  const kinds = MODE_GHOSTABLE_NODE_KINDS[mode];
  return kinds ? kinds.includes(node.kind as ModeObjectKind) : false;
}

/**
 * Unified Outliner visibility model (Fix C + Item 4):
 * There is no per-mode auto-hide; `isNodeShown(doc, id)` controls visibility across all modes.
 */
export function modeViewTag(
  doc: ProjectDocument,
  nodeId: NodeId,
  view: ModeView | undefined,
): ModeViewTag | null {
  if (!doc.nodes[nodeId] || !view) return null;
  return null;
}

/** True when the node is shown by unified document & parent visibility. */
export function isNodeDrawn(doc: ProjectDocument, nodeId: NodeId, view?: ModeView): boolean {
  if (!view) return isNodeShown(doc, nodeId);
  return isNodeShown(doc, nodeId);
}

/** Ids of visible cross-mode nodes (`sketch` in Part, `body` in Sketch), in document order. */
export function ghostNodeIds(doc: ProjectDocument, view: ModeView): readonly NodeId[] {
  const kind = otherModeKind(view.mode);
  return Object.values(doc.nodes)
    .filter((node) => node.kind === kind && isNodeShown(doc, node.id))
    .map((node) => node.id);
}
