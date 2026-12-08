import type { NodeId, ProjectDocument, RevolveAxis } from '@3da/core';
import { toggleRegionId } from '../../../features/svg-outputs/src/index';
import type { RevolveDraft } from '../../../features/revolve/src/index';
import { XY_PLANE_FRAME } from '../../../features/view-cube/src/index';
import { frameForSketch } from '../model/buildKernelProfiles';
import {
  ghostAxisHoverKey,
  ghostAxisSources,
  parseGhostAxisHoverKey,
  type GhostAxisHit,
} from '../model/ghostAxisPick';
import type { ExtrudeRegionPickBinding } from '../model/extrudeRegionPick';
import {
  ghostHoverKey,
  ghostRegionSources,
  parseGhostHoverKey,
  sketchRegions,
  type GhostProfileHit,
} from '../model/ghostProfilePick';
import type { RevolveFeatureModule } from './revolveLoader';

type BuiltFaceResults = Parameters<typeof frameForSketch>[2];

/** What the Revolve panel's canvas picking adds to the workspace (frame `mt-15`). */
export type RevolvePickState = {
  readonly binding: ExtrudeRegionPickBinding | null;
  /** Status pill hint while ghost profiles or axis lines can be picked. */
  readonly hint: string | undefined;
};

export const NO_REVOLVE_PICK: RevolvePickState = { binding: null, hint: undefined };

export const REVOLVE_PICK_HINT = 'pick a profile or axis';

type ModuleSubset = Pick<RevolveFeatureModule, 'validateRevolveDraft' | 'pickDefaultAxis'>;

/**
 * The draft's axis as it reads once the profile moves to `newSketchId`: a base axis is kept; a
 * sketch line stays the same line, marked as another sketch's when the profile sketch changed.
 */
function carriedAxis(draft: RevolveDraft, newSketchId: NodeId): RevolveAxis | null {
  const axis = draft.axis;
  if (axis === null || axis.kind === 'base' || axis.kind === 'axis-node') return axis;
  const owner = axis.sketchId ?? draft.sketchId;
  if (owner === null) return null;
  return owner === newSketchId
    ? { kind: 'line', entityId: axis.entityId }
    : { kind: 'line', entityId: axis.entityId, sketchId: owner };
}

/**
 * Draft patch for a click on a ghost profile: the Revolve takes that sketch and exactly that
 * profile. The axis is kept when it still works for the new profile, else the default axis.
 */
export function revolveProfilePickPatch(
  doc: ProjectDocument,
  draft: RevolveDraft,
  hit: GhostProfileHit,
  mod: ModuleSubset,
): Partial<RevolveDraft> {
  const base = { sketchId: hit.sketchId, profileIds: [hit.regionId], ghostPick: true } as const;
  const carried = carriedAxis(draft, hit.sketchId);
  const keeps =
    carried !== null &&
    mod.validateRevolveDraft(
      doc,
      { ...draft, ...base, axis: carried, operation: 'new-body' },
      false,
    ).ok;
  return { ...base, axis: keeps ? carried : mod.pickDefaultAxis(doc, hit.sketchId) };
}

/** Draft patch for a click on a ghost line: it becomes the axis (marked when from another sketch). */
export function revolveAxisPickPatch(
  draft: RevolveDraft,
  hit: GhostAxisHit,
): Partial<RevolveDraft> {
  return {
    axis: {
      kind: 'line',
      entityId: hit.entityId,
      ...(hit.sketchId !== draft.sketchId ? { sketchId: hit.sketchId } : {}),
    },
  };
}

/** Text of the axis chip for a line of another sketch, e.g. `Sketch 2 · Line 1`. */
export function ghostAxisLabel(sketchName: string, lineLabel: string): string {
  return `${sketchName} · ${lineLabel}`;
}

type Deps = {
  readonly doc: ProjectDocument;
  readonly draft: RevolveDraft | null;
  readonly editingFeatureId: NodeId | null;
  readonly updateDraft: (patch: Partial<RevolveDraft>) => void;
  readonly mod: ModuleSubset | null;
  readonly ghostSketchIds: readonly NodeId[];
  readonly built: BuiltFaceResults;
  readonly hoveredKey: string | null;
  readonly setHoveredKey: (key: string | null) => void;
};

/**
 * Canvas picking while Revolve is open (a new Revolve only): ghost sketch profiles pick the
 * profile, ghost lines in the profile plane pick the axis, and once a ghost profile is taken its
 * sketch's regions toggle on click. The binding reuses the Extrude region-pick plumbing.
 */
export function buildRevolvePickState(deps: Deps): RevolvePickState {
  const { doc, draft, mod, ghostSketchIds, built, hoveredKey, setHoveredKey } = deps;
  if (!draft || !mod || deps.editingFeatureId !== null) return NO_REVOLVE_PICK;
  const ownNode = draft.sketchId ? doc.nodes[draft.sketchId] : undefined;
  const ownSketch = ownNode?.kind === 'sketch' ? ownNode : null;
  const profiles = ghostRegionSources(
    doc,
    ghostSketchIds,
    draft.ghostPick ? draft.sketchId : null,
    built,
  );
  const axes = ghostAxisSources({ doc, ghostSketchIds, profileSketchId: draft.sketchId, built });
  const regions = draft.ghostPick && ownSketch ? sketchRegions(doc, ownSketch.id) : [];
  if (profiles.length === 0 && axes.length === 0 && regions.length === 0) return NO_REVOLVE_PICK;
  const allIds = regions.map((r) => r.outer.id);
  const pickedIds = draft.profileIds ?? allIds;
  const axis = draft.axis;
  const pickedAxis =
    axis?.kind === 'line' && (axis.sketchId ?? draft.sketchId) !== null
      ? { sketchId: axis.sketchId ?? draft.sketchId ?? '', entityId: axis.entityId }
      : null;
  const binding: ExtrudeRegionPickBinding = {
    active: regions.length > 0,
    frame: ownSketch ? frameForSketch(doc, ownSketch, built) : XY_PLANE_FRAME,
    regions,
    pickedIds,
    hoveredRegionId: hoveredKey,
    onHoverRegion: setHoveredKey,
    onToggleRegion: (id) => {
      deps.updateDraft({ profileIds: toggleRegionId(pickedIds, id, allIds) });
    },
    ghosts:
      profiles.length > 0
        ? {
            sources: profiles,
            hovered: parseGhostHoverKey(hoveredKey),
            onHover: (hit) => {
              setHoveredKey(hit ? ghostHoverKey(hit) : null);
            },
            onPick: (hit) => {
              setHoveredKey(null);
              deps.updateDraft(revolveProfilePickPatch(doc, draft, hit, mod));
            },
          }
        : undefined,
    axes:
      axes.length > 0
        ? {
            sources: axes,
            hovered: parseGhostAxisHoverKey(hoveredKey),
            picked: pickedAxis,
            onHover: (hit) => {
              setHoveredKey(hit ? ghostAxisHoverKey(hit) : null);
            },
            onPick: (hit) => {
              setHoveredKey(null);
              deps.updateDraft(revolveAxisPickPatch(draft, hit));
            },
          }
        : undefined,
  };
  return { binding, hint: REVOLVE_PICK_HINT };
}
