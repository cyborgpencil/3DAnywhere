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
 * How the Outliner and the canvas treat one node: `ghosted` (other-mode object whose eye
 * the user turned on), `auto-hidden` (other-mode object, eye off, hidden by the mode),
 * or `null` (the node follows its own `visible` flag).
 */
export function modeViewTag(
  doc: ProjectDocument,
  nodeId: NodeId,
  view: ModeView | undefined,
): ModeViewTag | null {
  const node = doc.nodes[nodeId];
  if (!view || !isOtherModeNode(node, view.mode) || !node?.visible) return null;
  return view.shown.has(nodeId) ? 'ghosted' : 'auto-hidden';
}

/** True when the node is drawn at all (fully, or as a ghost) under the mode view. */
export function isNodeDrawn(
  doc: ProjectDocument,
  nodeId: NodeId,
  view: ModeView | undefined,
): boolean {
  if (!isNodeShown(doc, nodeId)) return false;
  const node = doc.nodes[nodeId];
  if (!view || !isOtherModeNode(node, view.mode)) return true;
  return view.shown.has(nodeId);
}

/** Ids of other-mode nodes drawn as ghosts, in document order. */
export function ghostNodeIds(doc: ProjectDocument, view: ModeView): readonly NodeId[] {
  return Object.values(doc.nodes)
    .filter((node) => node.kind === otherModeKind(view.mode) && isNodeDrawn(doc, node.id, view))
    .map((node) => node.id);
}
