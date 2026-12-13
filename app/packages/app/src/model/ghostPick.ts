import type { CameraState } from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh, WorldViewCanvasProps } from '@3da/render';
import type { PickStore } from '../modeView/pickStore';
import { solidRefLabel } from '../selectOther/labels';
import type { WorldViewModule } from '../world/worldViewLoader';

/** Ghost picking for the Part-mode Select layer (frames `mt-10` to `mt-12`, `mt-14`). */
export type GhostPickBinding = {
  readonly store: PickStore;
  /** Ghost linework of the sketches whose eye is on, or null when none is drawn. */
  readonly linework: Pick<WorldViewCanvasProps, 'lines' | 'polylines'> | null;
  readonly bodyName: (solid: WorldSolidMesh) => string;
  readonly sketchName: (sketchId: string) => string;
};

export type ResolvedPick = {
  readonly solid: ModelSelectionRef | null;
  readonly ghostSketchId: string | null;
};

type Point = { readonly x: number; readonly y: number };

/**
 * The single topmost thing under the pointer (DESIGN.md section 12): a vertex or an edge of a
 * body first, then a ghost sketch line within a few px, then the body's face or body. A ghost
 * line beats a face because a face is under every pixel of the body; ghosts are hit by their
 * lines, not their interior, so the bodies under them stay pickable.
 */
export function resolveTopmost(
  mod: Pick<WorldViewModule, 'pickGhostLines'>,
  view: { readonly camera: CameraState; readonly viewport: WorldViewCanvasProps['viewport'] },
  point: Point,
  solid: ModelSelectionRef | null,
  pick: GhostPickBinding | undefined,
): ResolvedPick {
  const linework = pick?.linework;
  if (!linework || solid?.kind === 'vertex' || solid?.kind === 'edge' || solid?.kind === 'body') {
    return { solid, ghostSketchId: null };
  }
  const hit = mod.pickGhostLines({
    camera: view.camera,
    viewport: view.viewport,
    pointerPx: point,
    lines: linework.lines,
    polylines: linework.polylines,
  })[0];
  return hit ? { solid: null, ghostSketchId: hit.sketchId } : { solid, ghostSketchId: null };
}

/** The hover label for a resolved pick; a held finger covers the spot, so its label sits above. */
export function hoverChipFor(
  pick: GhostPickBinding,
  solids: readonly WorldSolidMesh[],
  resolved: ResolvedPick,
  point: Point,
  source: 'pointer' | 'touch',
): { readonly x: number; readonly y: number; readonly text: string } | null {
  const text =
    resolved.ghostSketchId !== null
      ? `${pick.sketchName(resolved.ghostSketchId)} · sketch`
      : resolved.solid
        ? solidRefLabel(resolved.solid, solids, pick.bodyName)
        : null;
  if (text === null) return null;
  return source === 'touch'
    ? { x: Math.max(8, point.x - 70), y: Math.max(8, point.y - 78), text }
    : { x: point.x + 18, y: point.y + 16, text };
}
