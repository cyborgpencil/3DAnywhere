import type { Feature, NodeId, ProjectDocument, SketchNode } from '@3da/core';
import type { ModelSelectionRef } from '@3da/render';
import {
  buildPickableProfileRegions,
  buildProfileRegions,
  detectOpenChainPaths,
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
  countPickedRegionsAndHoles,
  formatSvgExtrudeSubtitle,
} from '../../../features/svg-outputs/src/index';
import type { ExtrudeDraft } from '../../../features/extrude/src/index';
import { frameForSketch } from './buildKernelProfiles';
import type { ExtrudeRegionPickBinding, OpenCurvePickItem } from './extrudeRegionPick';
import { ghostProfileLabel, type GhostProfilePickBinding } from './ghostProfilePick';
import type { useExtrudeSession } from './useExtrudeSession';
import type { useModelSubscriptions } from './useModelSubscriptions';

/** Lists active-component sketches that contain at least one closed profile or open curve. */
export function listExtrudableSketchOptions(doc: ProjectDocument): ExtrudeSketchOption[] {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  const options: ExtrudeSketchOption[] = [];
  for (const id of comp.childIds) {
    const node = doc.nodes[id];
    if (node?.kind !== 'sketch') continue;
    const hasClosed = detectSketchProfiles(node).profiles.length > 0;
    const hasOpen = detectOpenChainPaths(node).length > 0;
    if (hasClosed || hasOpen) {
      options.push({ id: node.id, label: node.name });
    }
  }
  return options;
}

/** Collects pickable open-chain curves for a sketch with deterministic display labels. */
export function buildOpenCurveItems(sketch: SketchNode): OpenCurvePickItem[] {
  return detectOpenChainPaths(sketch).map((chain, idx) => ({
    id: chain.id,
    label: `Curve ${String(idx + 1)}`,
    pointsMm: chain.pointsMm,
  }));
}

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
        : { tooltip: 'Pick individual open sketch curves' },
    faces: !args.hasBody
      ? { disabled: true, tooltip: 'Create or import a body first' }
      : { tooltip: 'Filter selection to body faces' },
    bodies: !args.hasBody
      ? { disabled: true, tooltip: 'Create or import a body first' }
      : { tooltip: 'Filter selection to bodies' },
  };
}

function bodyLabelMap(doc: ProjectDocument, features: readonly Feature[]): Map<NodeId, string> {
  const map = new Map<NodeId, string>();
  for (const feature of features) {
    map.set(feature.id, feature.name);
  }
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'body' && node.sourceFeatureId) {
      map.set(node.sourceFeatureId, node.name);
    }
  }
  return map;
}

export function buildExtrudePickedDisplay(args: {
  readonly doc: ProjectDocument;
  readonly features: readonly Feature[];
  readonly draft: ExtrudeDraft;
  readonly regions: readonly ProfileRegion[];
  readonly pickedRegionIds: readonly NodeId[];
  readonly curves: readonly OpenCurvePickItem[];
  readonly selectedSolids: readonly ModelSelectionRef[];
}): {
  readonly summary: string | undefined;
  readonly chips: readonly ExtrudePickedChip[] | undefined;
} {
  const { doc, features, draft, regions, pickedRegionIds, curves, selectedSolids } = args;
  const filter = draft.pickFilter ?? 'profiles';
  if (draft.svgFileName || draft.ghostPick) {
    return { summary: undefined, chips: undefined };
  }
  if (filter === 'curves') {
    const activeIds =
      draft.curveIds !== undefined ? draft.curveIds : curves.map((curve) => curve.id);
    const labelById = new Map(curves.map((curve) => [curve.id, curve.label]));
    return {
      summary: `${String(activeIds.length)} of ${String(curves.length)} curves selected`,
      chips: activeIds.map((id) => ({ id, label: labelById.get(id) ?? id })),
    };
  }
  if (filter === 'bodies') {
    const labels = bodyLabelMap(doc, features);
    return {
      summary: `${String(draft.targetBodyIds.length)} selected`,
      chips: draft.targetBodyIds.map((id) => ({ id, label: labels.get(id) ?? id })),
    };
  }
  if (filter === 'faces') {
    const faceHits = selectedSolids.filter((item) => item.kind === 'face');
    return {
      summary: `${String(faceHits.length)} face selected`,
      chips: faceHits.map((face, idx) => ({
        id: `${face.handleId}:${String(face.faceId ?? idx)}`,
        label: `Face ${String(idx + 1)}`,
      })),
    };
  }
  if (draft.regionMode !== 'pick') {
    return { summary: undefined, chips: undefined };
  }
  const regionLabels = new Map<NodeId, string>();
  regions.forEach((region, idx) => {
    const suffix = region.depth % 2 === 1 ? ' (hole)' : '';
    regionLabels.set(region.outer.id, `Profile ${String(idx + 1)}${suffix}`);
  });
  return {
    summary: `${String(pickedRegionIds.length)} of ${String(regions.length)} selected`,
    chips: pickedRegionIds.map((id) => ({ id, label: regionLabels.get(id) ?? id })),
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
  readonly features: ReturnType<typeof useModelSubscriptions>['features'];
  readonly extrude: ReturnType<typeof useExtrudeSession>;
  readonly hoveredRegionId: NodeId | null;
  readonly setHoveredRegionId: (id: NodeId | null) => void;
  readonly ghostSketchIds: readonly NodeId[];
  readonly hasBodyExcept: (id: NodeId | null) => boolean;
  readonly ghosts: GhostProfilePickBinding | undefined;
};

function buildSketchSwitchCallback(
  s: RegionStateDeps['s'],
  extrude: RegionStateDeps['extrude'],
  setHoveredRegionId: (id: NodeId | null) => void,
  draft: ExtrudeDraft,
) {
  const sketchOptions =
    extrude.editingFeatureId === null && !draft.svgFileName
      ? listExtrudableSketchOptions(s.doc)
      : undefined;
  const onSelectSketch =
    sketchOptions && sketchOptions.length > 0
      ? (sketchId: string) => {
          setHoveredRegionId(null);
          const nextNode = s.doc.nodes[sketchId];
          const nextProfiles =
            nextNode?.kind === 'sketch'
              ? buildProfileRegions(detectSketchProfiles(nextNode).profiles)
              : [];
          extrude.updateDraft({
            sketchId,
            regionMode: nextProfiles.length > 0 ? 'all' : undefined,
            profileIds: nextProfiles.length > 0 ? nextProfiles.map((r) => r.outer.id) : undefined,
            curveIds: undefined,
            pickFilter: nextProfiles.length > 0 ? 'profiles' : 'curves',
            ghostPick: false,
          });
        }
      : undefined;
  return { sketchOptions, onSelectSketch };
}

function buildRemoveChipCallback(args: {
  readonly s: RegionStateDeps['s'];
  readonly extrude: RegionStateDeps['extrude'];
  readonly draft: ExtrudeDraft;
  readonly pickFilter: ExtrudeSelectionFilterKind;
  readonly activeCurveIds: readonly NodeId[];
  readonly pickedIds: readonly NodeId[];
}) {
  const { s, extrude, draft, pickFilter, activeCurveIds, pickedIds } = args;
  return (id: string): void => {
    if (pickFilter === 'curves')
      extrude.updateDraft({ curveIds: activeCurveIds.filter((c) => c !== id) });
    else if (pickFilter === 'bodies')
      extrude.updateDraft({ targetBodyIds: draft.targetBodyIds.filter((b) => b !== id) });
    else if (pickFilter === 'faces') {
      s.setSelectedSolids((cur) =>
        cur.filter((item, idx) => `${item.handleId}:${String(item.faceId ?? idx)}` !== id),
      );
    } else extrude.updateDraft({ profileIds: pickedIds.filter((p) => p !== id) });
  };
}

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
          extrude.updateDraft({
            pickFilter: nextFilter,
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
  const { s, extrude, hoveredRegionId, setHoveredRegionId, ghosts, ghostSketchIds } = deps;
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
      !draft.svgFileName && regionMode === 'all' && ghostSketchIds.includes(draft.sketchId),
    ghosts,
  };
}

export function buildExtrudeRegionState(deps: RegionStateDeps): ExtrudeRegionState {
  const { s, features, extrude, ghosts } = deps;
  const draft = extrude.draft;
  if (!draft) return NO_REGION_STATE;
  const profileHint = ghosts || draft.ghostPick ? 'pick a profile' : undefined;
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
    regionMode: draft.ghostPick || pickFilter !== 'profiles' ? undefined : regionMode,
    onRegionMode: h.onRegionMode,
    regionPick,
    hasPickedRegion:
      pickFilter === 'curves'
        ? draft.curveIds === undefined || draft.curveIds.length > 0
        : regionMode !== 'pick' || pickedIds.length > 0,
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
