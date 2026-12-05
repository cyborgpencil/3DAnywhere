import type { DocumentNode, NodeId, ProjectDocument } from '@3da/core';
import { isNodeShown } from './visibility';

/** The two work modes that hide each other's objects (DESIGN.md "Tool behaviour contract"). */
export type ModeViewMode = 'sketch' | 'part';

/** Which other-mode objects the user turned back on with the Outliner eye (session only). */
export type ModeView = {
  readonly mode: ModeViewMode;
  readonly shown: ReadonlySet<NodeId>;
};

export type ModeViewTag = 'auto-hidden' | 'ghosted';

/** The node kind that belongs to the other mode: Part hides sketches, Sketch hides bodies. */
export function otherModeKind(mode: ModeViewMode): 'sketch' | 'body' {
  return mode === 'part' ? 'sketch' : 'body';
}

export function isOtherModeNode(node: DocumentNode | undefined, mode: ModeViewMode): boolean {
  return node !== undefined && node.kind === otherModeKind(mode);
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
