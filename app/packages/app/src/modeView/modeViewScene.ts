import type { ProjectDocument } from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import {
  ghostNodeIds,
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
 * Solids the canvas draws under the mode view. Part draws every body; Sketch auto-hides bodies
 * and draws only those whose Outliner eye the user turned on, as ghosts. Tool previews stay.
 */
export function applyModeViewToSolids(
  solids: readonly WorldSolidMesh[],
  view: ModeView,
): readonly WorldSolidMesh[] {
  if (view.mode === 'part') return solids;
  return solids
    .filter(
      (solid) => solid.preview || (solid.bodyId !== undefined && view.shown.has(solid.bodyId)),
    )
    .map((solid) => (solid.preview ? solid : { ...solid, ghost: true }));
}

/** Ghost linework of the sketches the user turned back on in Part mode. */
export function ghostSketchLinework(
  doc: ProjectDocument,
  view: ModeView,
  emphasis?: GhostSketchEmphasis,
) {
  if (view.mode !== 'part' || view.shown.size === 0) return null;
  const ids = ghostNodeIds(doc, view).filter((id) => doc.nodes[id]?.kind === 'sketch');
  if (ids.length === 0) return null;
  return buildGhostSketchLinework(doc, ids, emphasis);
}

/**
 * Projected 2D outlines of eye-on ghost bodies for the face-on Sketch canvas view.
 * Returns `[]` outside Sketch mode or for imported meshes without feature edges.
 */
export function ghostFlatBodyOutlines(
  solids: readonly WorldSolidMesh[],
  view: ModeView,
  plane: PlaneFrame,
  cache?: Map<string, GhostFlatBodyOutline>,
): readonly GhostFlatBodyOutline[] {
  if (view.mode !== 'sketch' || view.shown.size === 0) return [];
  return buildGhostFlatOutlines(applyModeViewToSolids(solids, view), plane, cache);
}
