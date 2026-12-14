import type { NodeId, ProjectDocument } from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import {
  ghostNodeIds,
  isNodeShown,
  type ModeView,
  type ModeViewMode,
} from '../../../features/3d-view/src/outliner';
import type { PlaneFrame } from '../../../features/view-cube/src/index';
import { buildGhostSketchLinework, type GhostSketchEmphasis } from '../worldSketchBuilder';
import { buildGhostFlatOutlines, type GhostFlatBodyOutline } from './ghostFlatOutline';

const NO_SHOWN: ModeView['shown'] = new Set();

/** The store's snapshot for the mode the screen is in now (stale ids from another mode are dropped). */
export function modeViewFor(snapshot: ModeView, uiMode: ModeViewMode): ModeView {
  return snapshot.mode === uiMode ? snapshot : { mode: uiMode, shown: NO_SHOWN };
}

/**
 * Solids the canvas draws under unified visibility (`isNodeShown` already filtered explicitly
 * hidden nodes in `toWorldSolids`). In Sketch mode every visible non-preview solid renders as a
 * translucent ghost (including parametric & multi-body solids without a `BodyNode`) so 2D sketches stay clear.
 */
export function applyModeViewToSolids(
  solids: readonly WorldSolidMesh[],
  view: ModeView,
): readonly WorldSolidMesh[] {
  if (view.mode === 'part' || view.mode === 'cam' || view.mode === 'materials') return solids;
  return solids.map((solid) => (solid.preview ? solid : { ...solid, ghost: true }));
}

/**
 * Visible sketch linework across cross-mode switches:
 * - In Part mode: visible unconsumed/unhidden sketches + any `extraSketchIds` for open Part panels.
 * - In Sketch mode: all other visible sketches (`id !== doc.activeSketchId`) stay visible as ghosts.
 */
export function ghostSketchLinework(
  doc: ProjectDocument,
  view: ModeView,
  emphasis?: GhostSketchEmphasis,
  extraSketchIds?: readonly NodeId[],
  ghostHiddenSketchIds?: readonly NodeId[],
) {
  if (view.mode === 'sketch') {
    const otherIds = new Set(
      Object.values(doc.nodes)
        .filter(
          (node) =>
            node.kind === 'sketch' && node.id !== doc.activeSketchId && isNodeShown(doc, node.id),
        )
        .map((node) => node.id),
    );
    for (const id of ghostHiddenSketchIds ?? []) {
      if (doc.nodes[id]?.kind === 'sketch') otherIds.add(id);
    }
    if (otherIds.size === 0) return null;
    return buildGhostSketchLinework(doc, [...otherIds], emphasis);
  }
  if (view.mode !== 'part') return null;
  const shownIds = ghostNodeIds(doc, view);
  const merged = new Set<NodeId>(shownIds.filter((id) => doc.nodes[id]?.kind === 'sketch'));
  for (const id of extraSketchIds ?? []) {
    if (doc.nodes[id]?.kind === 'sketch') merged.add(id);
  }
  for (const id of ghostHiddenSketchIds ?? []) {
    if (doc.nodes[id]?.kind === 'sketch') merged.add(id);
  }
  if (merged.size === 0) return null;
  return buildGhostSketchLinework(doc, [...merged], emphasis);
}

/**
 * Projected 2D outlines of visible bodies for the face-on Sketch canvas view.
 * Returns `[]` outside Sketch mode or when no non-preview solids are visible.
 */
export function ghostFlatBodyOutlines(
  solids: readonly WorldSolidMesh[],
  view: ModeView,
  plane: PlaneFrame,
  cache?: Map<string, GhostFlatBodyOutline>,
): readonly GhostFlatBodyOutline[] {
  if (view.mode !== 'sketch') return [];
  return buildGhostFlatOutlines(applyModeViewToSolids(solids, view), plane, cache);
}
