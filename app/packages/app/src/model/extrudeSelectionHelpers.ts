import type { Feature, NodeId, SketchNode } from '@3da/core';
import type { ModelSelectionRef } from '@3da/render';
import {
  buildPickableProfileRegions,
  buildProfileRegions,
  detectSketchProfiles,
  type ProfileRegion,
} from '@3da/sketch';
import type {
  ExtrudeFilterOptionAvailability,
  ExtrudePickedChip,
  ExtrudeSelectionFilterKind,
  ExtrudeSketchOption,
} from '@3da/ui';
import {
  formatSvgExtrudeSubtitle,
  countPickedRegionsAndHoles,
} from '../../../features/svg-outputs/src/index';
import type { ExtrudeDraft } from '../../../features/extrude/src/index';
import { frameForSketch } from './buildKernelProfiles';
import type { ExtrudeRegionPickBinding, OpenCurvePickItem } from './extrudeRegionPick';
import type { GhostCurvePickBinding } from './ghostCurvePick';
import { ghostProfileLabel, type GhostProfilePickBinding } from './ghostProfilePick';
import type { useExtrudeSession } from './useExtrudeSession';
import type { useModelSubscriptions } from './useModelSubscriptions';
import {
  buildExtrudePickedDisplay,
  buildOpenCurveItems,
  buildRemoveChipCallback,
  buildSketchSwitchCallback,
  listExtrudableSketchOptions,
} from './extrudeSketchOptions';

export { buildExtrudePickedDisplay, buildOpenCurveItems, listExtrudableSketchOptions };

export function togglePickedId(list: readonly NodeId[], id: NodeId): NodeId[] {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

export function filterAvailabilityForExtrude(args: {
  readonly profileCount: number;
  readonly curveCount: number;
  readonly hasBody: boolean;
}): Readonly<Partial<Record<ExtrudeSelectionFilterKind, ExtrudeFilterOptionAvailability>>> {
  return {
    profiles:
      args.profileCount === 0
        ? { disabled: true, tooltip: 'Sketch has no closed profiles' }
        : { tooltip: 'Pick closed sketch profiles' },
    curves:
      args.curveCount === 0
        ? { disabled: true, tooltip: 'Sketch has no open curves' }
        : { tooltip: 'Pick individual sketch edges or open curves' },
    faces: !args.hasBody
      ? { disabled: true, tooltip: 'Create or import a body first' }
      : { tooltip: 'Filter selection to body faces' },
    bodies: !args.hasBody
      ? { disabled: true, tooltip: 'Create or import a body first' }
      : { tooltip: 'Filter selection to bodies' },
  };
}

export type ExtrudeRegionState = {
  readonly headerSubtitle: string | undefined;
  readonly regionMode: 'all' | 'pick' | undefined;
  readonly onRegionMode: ((mode: 'all' | 'pick') => void) | undefined;
  readonly regionPick: ExtrudeRegionPickBinding | null;
  readonly hasPickedRegion: boolean;
  readonly profileLabel: string | undefined;
  readonly profileHint: string | undefined;
  readonly sketchOptions: readonly ExtrudeSketchOption[] | undefined;
  readonly onSelectSketch: ((sketchId: string) => void) | undefined;
  readonly pickFilter: ExtrudeSelectionFilterKind | undefined;
  readonly filterAvailability:
    | Readonly<Partial<Record<ExtrudeSelectionFilterKind, ExtrudeFilterOptionAvailability>>>
    | undefined;
  readonly onPickFilter: ((filter: ExtrudeSelectionFilterKind) => void) | undefined;
  readonly pickedSummary: string | undefined;
  readonly pickedChips: readonly ExtrudePickedChip[] | undefined;
  readonly onRemovePickedChip: ((id: string) => void) | undefined;
};

const NO_REGION_STATE: ExtrudeRegionState = {
  headerSubtitle: undefined,
  regionMode: undefined,
  onRegionMode: undefined,
  regionPick: null,
  hasPickedRegion: true,
  profileLabel: undefined,
  profileHint: undefined,
  sketchOptions: undefined,
  onSelectSketch: undefined,
  pickFilter: undefined,
  filterAvailability: undefined,
  onPickFilter: undefined,
  pickedSummary: undefined,
  pickedChips: undefined,
  onRemovePickedChip: undefined,
};

type RegionStateDeps = {
  readonly s: ReturnType<typeof useModelSubscriptions>;
  readonly features: readonly Feature[];
  readonly extrude: ReturnType<typeof useExtrudeSession>;
  readonly hoveredRegionId: NodeId | null;
  readonly setHoveredRegionId: (id: NodeId | null) => void;
  readonly ghostSketchIds: readonly NodeId[];
  readonly hasBodyExcept: (id: NodeId | null) => boolean;
  readonly ghosts: GhostProfilePickBinding | undefined;
  readonly ghostCurves?: GhostCurvePickBinding | undefined;
};

function buildFilterAndRegionHandlers(args: {
  readonly deps: RegionStateDeps;
  readonly draft: ExtrudeDraft;
  readonly regionMode: 'all' | 'pick' | undefined;
  readonly allIds: readonly NodeId[];
  readonly curves: readonly OpenCurvePickItem[];
  readonly detectedProfiles: ReturnType<typeof detectSketchProfiles>['profiles'];
}) {
  const { deps, draft, regionMode, allIds, curves, detectedProfiles } = args;
  const { extrude, setHoveredRegionId } = deps;
  const filterAvailability =
    !draft.svgFileName && !draft.ghostPick
      ? filterAvailabilityForExtrude({
          profileCount: detectedProfiles.length,
          curveCount: curves.length,
          hasBody: deps.hasBodyExcept(extrude.editingFeatureId),
        })
      : undefined;
  const onPickFilter =
    !draft.svgFileName && !draft.ghostPick
      ? (nextFilter: ExtrudeSelectionFilterKind) => {
          setHoveredRegionId(null);
          const pickNewEdges =
            nextFilter === 'curves' &&
            !draft.allVisibleSketches &&
            detectedProfiles.length > 0 &&
            draft.pickFilter !== 'curves';
          extrude.updateDraft({
            pickFilter: nextFilter,
            ...(pickNewEdges ? { curveIds: draft.curveIds ?? [] } : {}),
            ...(nextFilter === 'profiles' && regionMode === undefined
              ? { regionMode: 'all', profileIds: allIds }
              : {}),
          });
        }
      : undefined;
  const onRegionMode =
    draft.ghostPick || detectedProfiles.length === 0
      ? undefined
      : (mode: 'all' | 'pick') => {
          setHoveredRegionId(null);
          if (mode === regionMode) return;
          extrude.updateDraft(
            mode === 'all'
              ? { regionMode: 'all', profileIds: allIds, pickFilter: 'profiles' }
              : {
                  regionMode: 'pick',
                  profileIds: !draft.svgFileName
                    ? buildPickableProfileRegions(detectedProfiles).map((r) => r.outer.id)
                    : allIds,
                  pickFilter: 'profiles',
                },
          );
        };
  return { filterAvailability, onPickFilter, onRegionMode };
}

function buildExtrudeHandlers(args: {
  readonly deps: RegionStateDeps;
  readonly pickFilter: ExtrudeSelectionFilterKind;
  readonly regionMode: 'all' | 'pick' | undefined;
  readonly allIds: readonly NodeId[];
  readonly pickedIds: readonly NodeId[];
  readonly curves: readonly OpenCurvePickItem[];
  readonly detectedProfiles: ReturnType<typeof detectSketchProfiles>['profiles'];
}) {
  const { deps, pickFilter, regionMode, allIds, pickedIds, curves, detectedProfiles } = args;
  const { s, extrude, setHoveredRegionId } = deps;
  const draft = extrude.draft;
  if (!draft) {
    return {
      sketchOptions: undefined,
      onSelectSketch: undefined,
      filterAvailability: undefined,
      onPickFilter: undefined,
      onRegionMode: undefined,
      onRemovePickedChip: undefined,
      onToggleCurve: () => undefined,
      activeCurveIds: [] as readonly NodeId[],
    };
  }
  const { sketchOptions, onSelectSketch } = buildSketchSwitchCallback(
    s,
    extrude,
    setHoveredRegionId,
    draft,
  );
  const { filterAvailability, onPickFilter, onRegionMode } = buildFilterAndRegionHandlers({
    deps,
    draft,
    regionMode,
    allIds,
    curves,
    detectedProfiles,
  });
  const activeCurveIds = draft.curveIds ?? curves.map((c) => c.id);
  const onToggleCurve = (id: NodeId): void => {
    extrude.updateDraft({ curveIds: togglePickedId(activeCurveIds, id) });
  };
  const onRemovePickedChip = buildRemoveChipCallback({
    s,
    extrude,
    draft,
    pickFilter,
    activeCurveIds,
    pickedIds,
  });
  return {
    sketchOptions,
    onSelectSketch,
    filterAvailability,
    onPickFilter,
    onRegionMode,
    onRemovePickedChip,
    onToggleCurve,
    activeCurveIds,
  };
}

function createRegionPickBinding(args: {
  readonly deps: RegionStateDeps;
  readonly sketch: SketchNode;
  readonly draft: ExtrudeDraft;
  readonly pickFilter: ExtrudeSelectionFilterKind;
  readonly regionMode: 'all' | 'pick' | undefined;
  readonly regions: readonly ProfileRegion[];
  readonly pickedIds: readonly NodeId[];
  readonly curves: readonly OpenCurvePickItem[];
  readonly activeCurveIds: readonly NodeId[];
  readonly onToggleCurve: (id: NodeId) => void;
}): ExtrudeRegionPickBinding {
  const {
    deps,
    sketch,
    draft,
    pickFilter,
    regionMode,
    regions,
    pickedIds,
    curves,
    activeCurveIds,
    onToggleCurve,
  } = args;
  const { s, extrude, hoveredRegionId, setHoveredRegionId, ghosts, ghostCurves, ghostSketchIds } =
    deps;
  return {
    active: regionMode === 'pick' && pickFilter === 'profiles',
    frame: frameForSketch(s.doc, sketch, s.lastResult),
    regions,
    pickedIds,
    hoveredRegionId,
    onHoverRegion: setHoveredRegionId,
    onToggleRegion: (id) => {
      if (regionMode === 'pick') extrude.updateDraft({ profileIds: togglePickedId(pickedIds, id) });
    },
    pickFilter,
    curves,
    pickedCurveIds: activeCurveIds,
    hoveredCurveId: hoveredRegionId,
    onHoverCurve: setHoveredRegionId,
    onToggleCurve,
    suppressOwnRegionsOverlay:
      Boolean(draft.allVisibleSketches) ||
      (!draft.svgFileName && regionMode === 'all' && ghostSketchIds.includes(draft.sketchId)),
    ghosts,
    ghostCurves,
  };
}

function hasPickedRegionForDraft(
  draft: ExtrudeDraft,
  pickFilter: ExtrudeSelectionFilterKind,
  regionMode: 'all' | 'pick' | undefined,
  pickedIds: readonly NodeId[],
): boolean {
  if (draft.allVisibleSketches === true) return true;
  if (pickFilter === 'curves') return draft.curveIds === undefined || draft.curveIds.length > 0;
  return regionMode !== 'pick' || pickedIds.length > 0;
}

function resolveExtrudeProfileHint(
  draft: ExtrudeDraft,
  ghosts: GhostProfilePickBinding | undefined,
): string | undefined {
  const showHint =
    Boolean(draft.allVisibleSketches) ||
    Boolean(draft.ghostPick) ||
    Boolean(
      ghosts?.sources.some((src) => src.sketchId !== draft.sketchId || src.regions.length > 1),
    );
  return showHint ? 'pick a profile' : undefined;
}

export function buildExtrudeRegionState(deps: RegionStateDeps): ExtrudeRegionState {
  const { s, features, extrude, ghosts } = deps;
  const draft = extrude.draft;
  if (!draft) return NO_REGION_STATE;
  const profileHint = resolveExtrudeProfileHint(draft, ghosts);
  const sketch = s.doc.nodes[draft.sketchId];
  if (sketch?.kind !== 'sketch') return { ...NO_REGION_STATE, profileHint };
  const detectedProfiles = detectSketchProfiles(sketch).profiles;
  const curves = buildOpenCurveItems(sketch);
  const pickFilter: ExtrudeSelectionFilterKind =
    draft.pickFilter ?? (detectedProfiles.length > 0 ? 'profiles' : 'curves');
  const regionMode = draft.regionMode;
  const regions =
    !draft.svgFileName && regionMode === 'pick'
      ? buildPickableProfileRegions(detectedProfiles)
      : buildProfileRegions(detectedProfiles);
  const allIds = regions.map((r) => r.outer.id);
  const pickedIds = regionMode === 'all' ? allIds : (draft.profileIds ?? []);
  const counts = countPickedRegionsAndHoles(regions, pickedIds);
  const h = buildExtrudeHandlers({
    deps,
    pickFilter,
    regionMode,
    allIds,
    pickedIds,
    curves,
    detectedProfiles,
  });
  const picked = buildExtrudePickedDisplay({
    doc: s.doc,
    features,
    draft: { ...draft, pickFilter },
    regions,
    pickedRegionIds: pickedIds,
    curves,
    selectedSolids: s.selectedSolids,
  });
  const regionPick = createRegionPickBinding({
    deps,
    sketch,
    draft,
    pickFilter,
    regionMode,
    regions,
    pickedIds,
    curves,
    activeCurveIds: h.activeCurveIds,
    onToggleCurve: h.onToggleCurve,
  });
  return {
    headerSubtitle: draft.svgFileName
      ? formatSvgExtrudeSubtitle(
          sketch.name,
          counts.regionCount,
          counts.holeCount,
          draft.svgFileName,
        )
      : undefined,
    regionMode:
      draft.ghostPick || draft.allVisibleSketches || pickFilter !== 'profiles'
        ? undefined
        : regionMode,
    onRegionMode: h.onRegionMode,
    regionPick,
    hasPickedRegion: hasPickedRegionForDraft(draft, pickFilter, regionMode, pickedIds),
    profileLabel: draft.ghostPick
      ? ghostProfileLabel(sketch.name, pickedIds.length, allIds.length)
      : undefined,
    profileHint,
    sketchOptions: h.sketchOptions,
    onSelectSketch: h.onSelectSketch,
    pickFilter: draft.svgFileName || draft.ghostPick ? undefined : pickFilter,
    filterAvailability: h.filterAvailability,
    onPickFilter: h.onPickFilter,
    pickedSummary: picked.summary,
    pickedChips: picked.chips,
    onRemovePickedChip: h.onRemovePickedChip,
  };
}

/** Toggles body targets in Extrude `Bodies` filter mode when clicking solids in 3D view. */
export function handleExtrudeBodyFilterPick(args: {
  readonly draft: ExtrudeDraft;
  readonly pickSolids: readonly { readonly handleId: string; readonly featureId: NodeId | null }[];
  readonly hits: readonly ModelSelectionRef[];
  readonly updateDraft: (patch: Partial<ExtrudeDraft>) => void;
}): boolean {
  if (args.draft.pickFilter !== 'bodies') return false;
  const hit = args.hits[0];
  const solid = hit ? args.pickSolids.find((item) => item.handleId === hit.handleId) : undefined;
  if (solid?.featureId) {
    args.updateDraft({ targetBodyIds: togglePickedId(args.draft.targetBodyIds, solid.featureId) });
  }
  return true;
}
