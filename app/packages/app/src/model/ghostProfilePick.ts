import type { CameraState, NodeId, ProjectDocument } from '@3da/core';
import {
  buildPickableProfileRegions,
  detectSketchProfiles,
  findProfileRegionAtPoint,
  polygonAreaMm2,
  type ProfileRegion,
} from '@3da/sketch';
import { ghostNodeIds, type ModeView } from '../../../features/3d-view/src/outliner';
import type { ExtrudeDraft } from '../../../features/extrude/src/index';
import { modeViewFor } from '../modeView/modeViewScene';
import type { PlaneFrame } from '../../../features/view-cube/src/index';
import { projectCanvasToSketch } from '../sketchProjection';
import { frameForSketch } from './buildKernelProfiles';

type BuiltFaceResults = Parameters<typeof frameForSketch>[2];

/**
 * Part mode, Extrude open: the closed profiles of the sketches whose Outliner eye is on (drawn
 * ghosted) are pickable as the Extrude profile (DESIGN.md section 4, frame `mt-06`). Hidden
 * sketches never are.
 */
export type GhostProfileSource = {
  readonly sketchId: NodeId;
  readonly frame: PlaneFrame;
  readonly regions: readonly ProfileRegion[];
};

export type GhostProfileHit = { readonly sketchId: NodeId; readonly regionId: NodeId };

export type GhostProfilePickBinding = {
  readonly sources: readonly GhostProfileSource[];
  readonly hovered: GhostProfileHit | null;
  readonly onHover: (hit: GhostProfileHit | null) => void;
  readonly onPick: (hit: GhostProfileHit) => void;
};

const KEY_SEP = '|';

/** The hover state stores a ghost hit as one string next to plain region ids. */
export function ghostHoverKey(hit: GhostProfileHit): string {
  return `ghost${KEY_SEP}${hit.sketchId}${KEY_SEP}${hit.regionId}`;
}

export function parseGhostHoverKey(key: string | null): GhostProfileHit | null {
  if (key === null) return null;
  const parts = key.split(KEY_SEP);
  if (parts.length !== 3 || parts[0] !== 'ghost' || !parts[1] || !parts[2]) return null;
  return { sketchId: parts[1], regionId: parts[2] };
}

/** Closed regions of a sketch (every closed loop, including nested holes, individually pickable). */
export function sketchRegions(doc: ProjectDocument, sketchId: NodeId): readonly ProfileRegion[] {
  const sketch = doc.nodes[sketchId];
  if (sketch?.kind !== 'sketch') return [];
  return buildPickableProfileRegions(detectSketchProfiles(sketch).profiles);
}

/**
 * Sources for ghost profile picking: every eye-on sketch with a closed profile. A new Extrude
 * only (re-editing keeps its sketch), and the draft's own sketch is left out while its regions
 * are already being picked (the region overlay handles those).
 */
export function ghostProfileSources(args: {
  readonly doc: ProjectDocument;
  readonly ghostSketchIds: readonly NodeId[];
  readonly draft: ExtrudeDraft;
  readonly editing: boolean;
  readonly built: BuiltFaceResults;
}): GhostProfileSource[] {
  const { doc, ghostSketchIds, draft, editing, built } = args;
  if (editing || draft.svgFileName) return [];
  const skipSketchId = draft.regionMode === 'pick' ? draft.sketchId : null;
  return ghostRegionSources(doc, ghostSketchIds, skipSketchId, built);
}

/**
 * Closed profiles of every eye-on sketch, as pick sources. `skipSketchId` leaves out the sketch a
 * tool already takes its profiles from (its own region overlay handles those). Shared by Extrude
 * and Revolve.
 */
export function ghostRegionSources(
  doc: ProjectDocument,
  ghostSketchIds: readonly NodeId[],
  skipSketchId: NodeId | null,
  built: BuiltFaceResults,
): GhostProfileSource[] {
  const out: GhostProfileSource[] = [];
  for (const sketchId of ghostSketchIds) {
    if (sketchId === skipSketchId) continue;
    const sketch = doc.nodes[sketchId];
    if (sketch?.kind !== 'sketch') continue;
    const regions = sketchRegions(doc, sketchId);
    if (regions.length === 0) continue;
    out.push({ sketchId, frame: frameForSketch(doc, sketch, built), regions });
  }
  return out;
}

/** The ghost profile under a canvas point (the smallest one when sketches overlap). */
export function pickGhostProfileAt(
  sources: readonly GhostProfileSource[],
  point: { readonly x: number; readonly y: number },
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
): GhostProfileHit | null {
  let best: GhostProfileHit | null = null;
  let bestArea = Infinity;
  for (const source of sources) {
    const ptMm = projectCanvasToSketch(point, viewport, camera, source.frame);
    const region = findProfileRegionAtPoint(ptMm, source.regions);
    if (!region) continue;
    // Overlapping sketches: the smallest profile under the pointer wins (the inner one).
    const area = Math.abs(polygonAreaMm2(region.outer.polygonMm));
    if (area < bestArea) {
      bestArea = area;
      best = { sketchId: source.sketchId, regionId: region.outer.id };
    }
  }
  return best;
}

/**
 * The draft patch for a click on a ghost profile: the Extrude takes that sketch and exactly that
 * profile (more profiles of the same sketch are then toggled on its region overlay).
 */
export function draftPatchForGhostPick(hit: GhostProfileHit): Partial<ExtrudeDraft> {
  return {
    sketchId: hit.sketchId,
    regionMode: 'pick',
    profileIds: [hit.regionId],
    ghostPick: true,
  };
}

/** The read-only Profile field text: `Sketch 3 · 1 of 2`, or a prompt when nothing is picked. */
export function ghostProfileLabel(sketchName: string, picked: number, total: number): string {
  return picked === 0 ? 'pick a profile' : `${sketchName} · ${String(picked)} of ${String(total)}`;
}

/** The first picked ghost sketch that has a closed profile (Extrude opens on it), or null. */
export function pickedGhostSketchForExtrude(
  doc: ProjectDocument,
  pickedSketchIds: ReadonlySet<string>,
  ghostSketchIds: readonly NodeId[],
): NodeId | null {
  for (const id of pickedSketchIds) {
    if (ghostSketchIds.includes(id) && sketchRegions(doc, id).length > 0) return id;
  }
  return null;
}

/** Sketches drawn ghosted in Part mode now (their Outliner eye is on). */
export function partGhostSketchIds(doc: ProjectDocument, snapshot: ModeView): readonly NodeId[] {
  const view = modeViewFor(snapshot, 'part');
  if (view.shown.size === 0) return [];
  return ghostNodeIds(doc, view).filter((id) => doc.nodes[id]?.kind === 'sketch');
}
