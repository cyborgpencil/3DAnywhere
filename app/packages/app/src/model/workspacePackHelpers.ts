import type { NodeId, ProjectDocument } from '@3da/core';
import type { ToolPreviewSpec, WorldSolidMesh } from '@3da/render';
import { buildProfileRegions, detectSketchProfiles } from '@3da/sketch';
import type { MoveFieldKey, TimelineFeatureStatus } from '@3da/ui';
import {
  countPickedRegionsAndHoles,
  formatSvgExtrudeSubtitle,
  summarizeSketchRegions,
  toggleRegionId,
} from '../../../features/svg-outputs/src/index';
import type { BooleanSession } from '../boolean/useBooleanSession';
import type { FilletSession } from '../fillet/useFilletSession';
import { editWorkspaceFeature } from '../fillet/filletWorkspaceHelpers';
import type { HoleSession } from '../hole/useHoleSession';
import { getLoadedRevolveFeature } from '../revolve/revolveLoader';
import { buildRevolvePickState } from '../revolve/revolveGhostBinding';
import type { RevolveSession } from '../revolve/useRevolveSession';
import type { AppRuntime } from '../runtime';
import { frameForSketch } from './buildKernelProfiles';
import type { ExtrudeHandleBinding } from './ExtrudeHandleChrome';
import { extrudeHandleAxis } from './extrudeHandle';
import type { ExtrudeRegionPickBinding } from './extrudeRegionPick';
import {
  draftPatchForGhostPick,
  ghostHoverKey,
  ghostProfileLabel,
  ghostProfileSources,
  parseGhostHoverKey,
  pickedGhostSketchForExtrude,
  type GhostProfilePickBinding,
} from './ghostProfilePick';
import type { useExtrudeSession } from './useExtrudeSession';
import type { useModelSubscriptions } from './useModelSubscriptions';
import type { MoveGizmoSession } from './useMoveGizmoSession';

export type PackWorkspaceDeps = {
  readonly runtime: AppRuntime;
  readonly s: ReturnType<typeof useModelSubscriptions>;
  readonly features: ReturnType<typeof useModelSubscriptions>['features'];
  readonly solids: readonly WorldSolidMesh[];
  readonly toolPreview: ToolPreviewSpec | null;
  readonly committedSolids: readonly WorldSolidMesh[];
  readonly hasExtrudeProfile: boolean;
  readonly sketchHasProfile: (id: NodeId | null) => boolean;
  readonly hasRevolveProfile: boolean;
  readonly draftSketchOpen: boolean;
  readonly hasBodyExcept: (id: NodeId | null) => boolean;
  readonly canHole: boolean;
  readonly extrude: ReturnType<typeof useExtrudeSession>;
  readonly hoveredRegionId: NodeId | null;
  readonly setHoveredRegionId: (id: NodeId | null) => void;
  /** Sketches drawn ghosted in Part mode (Outliner eye on); their profiles are pickable. */
  readonly ghostSketchIds: readonly NodeId[];
  readonly revolve: RevolveSession;
  readonly hole: HoleSession;
  readonly fillet: FilletSession;
  readonly moveGizmo: MoveGizmoSession;
  readonly booleanSession: BooleanSession;
  readonly moveFieldOpenerRef: { current: ((key: MoveFieldKey) => void) | null };
};

export function buildFeatureStatusMap(
  lastResult: ReturnType<typeof useModelSubscriptions>['lastResult'],
): Record<string, TimelineFeatureStatus> {
  const out: Record<string, TimelineFeatureStatus> = {};
  for (const report of lastResult?.featureReports ?? []) {
    out[report.featureId] = { status: report.status, message: report.message };
  }
  return out;
}

export function bindExtrudeHandle(
  doc: ProjectDocument,
  extrude: ReturnType<typeof useExtrudeSession>,
): ExtrudeHandleBinding | null {
  const draft = extrude.draft;
  if (draft === null) return null;
  const axis = extrudeHandleAxis(doc, draft);
  if (axis === null) return null;
  return {
    axis,
    distanceMm: draft.distanceMm,
    direction: draft.direction,
    displayUnit: doc.units.displayUnit,
    onDepth: (distanceMm) => {
      extrude.updateDraft({ distanceMm });
    },
  };
}

type ExtrudeRegionState = {
  readonly headerSubtitle: string | undefined;
  readonly regionMode: 'all' | 'pick' | undefined;
  readonly onRegionMode: ((mode: 'all' | 'pick') => void) | undefined;
  readonly regionPick: ExtrudeRegionPickBinding | null;
  readonly hasPickedRegion: boolean;
  readonly profileLabel: string | undefined;
  readonly profileHint: string | undefined;
};

const NO_REGION_STATE: ExtrudeRegionState = {
  headerSubtitle: undefined,
  regionMode: undefined,
  onRegionMode: undefined,
  regionPick: null,
  hasPickedRegion: true,
  profileLabel: undefined,
  profileHint: undefined,
};

function buildGhostBinding(deps: PackWorkspaceDeps): GhostProfilePickBinding | undefined {
  const { s, extrude, hoveredRegionId, setHoveredRegionId } = deps;
  const draft = extrude.draft;
  if (!draft) return undefined;
  const sources = ghostProfileSources({
    doc: s.doc,
    ghostSketchIds: deps.ghostSketchIds,
    draft,
    editing: extrude.editingFeatureId !== null,
    built: s.lastResult,
  });
  if (sources.length === 0) return undefined;
  return {
    sources,
    hovered: parseGhostHoverKey(hoveredRegionId),
    onHover: (hit) => {
      setHoveredRegionId(hit ? ghostHoverKey(hit) : null);
    },
    onPick: (hit) => {
      setHoveredRegionId(null);
      extrude.updateDraft(draftPatchForGhostPick(hit));
    },
  };
}

function buildExtrudeRegionState(deps: PackWorkspaceDeps): ExtrudeRegionState {
  const { s, extrude, hoveredRegionId, setHoveredRegionId } = deps;
  const draft = extrude.draft;
  if (!draft) return NO_REGION_STATE;
  const ghosts = buildGhostBinding(deps);
  const profileHint = ghosts || draft.ghostPick ? 'pick a profile' : undefined;
  const sketch = s.doc.nodes[draft.sketchId];
  const regionMode = draft.regionMode;
  if (!regionMode || sketch?.kind !== 'sketch') {
    if (!ghosts || sketch?.kind !== 'sketch') return { ...NO_REGION_STATE, profileHint };
    const regionPick: ExtrudeRegionPickBinding = {
      active: false,
      frame: frameForSketch(s.doc, sketch, s.lastResult),
      regions: [],
      pickedIds: [],
      hoveredRegionId: null,
      onHoverRegion: setHoveredRegionId,
      onToggleRegion: () => undefined,
      ghosts,
    };
    return { ...NO_REGION_STATE, regionPick, profileHint };
  }
  const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);
  const allIds = regions.map((r) => r.outer.id);
  const pickedIds = regionMode === 'all' ? allIds : (draft.profileIds ?? []);
  const counts = countPickedRegionsAndHoles(regions, pickedIds);
  const headerSubtitle = draft.svgFileName
    ? formatSvgExtrudeSubtitle(sketch.name, counts.regionCount, counts.holeCount, draft.svgFileName)
    : undefined;
  const onRegionMode = (mode: 'all' | 'pick'): void => {
    setHoveredRegionId(null);
    extrude.updateDraft(
      mode === 'all'
        ? { regionMode: 'all', profileIds: allIds }
        : { regionMode: 'pick', profileIds: draft.profileIds ?? allIds },
    );
  };
  const regionPick: ExtrudeRegionPickBinding = {
    active: regionMode === 'pick',
    frame: frameForSketch(s.doc, sketch, s.lastResult),
    regions,
    pickedIds,
    hoveredRegionId,
    onHoverRegion: setHoveredRegionId,
    onToggleRegion: (id) => {
      if (regionMode !== 'pick') return;
      extrude.updateDraft({ profileIds: toggleRegionId(pickedIds, id, allIds) });
    },
    ghosts,
  };
  return {
    headerSubtitle,
    regionMode,
    // A ghost-picked profile shows the read-only Profile field instead of All closed / Pick.
    onRegionMode: draft.ghostPick ? undefined : onRegionMode,
    regionPick,
    hasPickedRegion: regionMode !== 'pick' || pickedIds.length > 0,
    profileLabel: draft.ghostPick
      ? ghostProfileLabel(sketch.name, pickedIds.length, allIds.length)
      : undefined,
    profileHint,
  };
}

export function packExtrudeBindings(
  deps: PackWorkspaceDeps,
  sketchIsOpenFn: (runtime: AppRuntime, sketchId: NodeId | null) => boolean,
) {
  const { runtime, s, features, extrude } = deps;
  const regionState = buildExtrudeRegionState(deps);
  const revolvePick = buildRevolvePickState({
    doc: s.doc,
    draft: deps.revolve.draft,
    editingFeatureId: deps.revolve.editingFeatureId,
    updateDraft: deps.revolve.updateDraft,
    mod: getLoadedRevolveFeature(),
    ghostSketchIds: deps.ghostSketchIds,
    built: s.lastResult,
    hoveredKey: deps.hoveredRegionId,
    setHoveredKey: deps.setHoveredRegionId,
  });
  const draftHasProfile = extrude.draft
    ? deps.sketchHasProfile(extrude.draft.sketchId)
    : deps.hasExtrudeProfile;
  return {
    draft: extrude.draft,
    openSketch: extrude.draft
      ? sketchIsOpenFn(runtime, extrude.draft.sketchId)
      : deps.draftSketchOpen,
    hasExistingBody: deps.hasBodyExcept(extrude.editingFeatureId),
    editingName: features.find((feature) => feature.id === extrude.editingFeatureId)?.name,
    extrudeHeaderSubtitle: regionState.headerSubtitle,
    extrudeRegionMode: regionState.regionMode,
    onExtrudeRegionMode: regionState.onRegionMode,
    extrudeRegionPick: revolvePick.binding ?? regionState.regionPick,
    revolveProfileHint: revolvePick.hint,
    extrudeProfileLabel: regionState.profileLabel,
    extrudeProfileHint: regionState.profileHint,
    extrudeHandle: bindExtrudeHandle(s.doc, extrude),
    canApply:
      draftHasProfile &&
      regionState.hasPickedRegion &&
      (extrude.draft?.distanceMm ?? 0) > 0 &&
      s.kernelStatus === 'ready',
    updateDraft: extrude.updateDraft,
    applyDraft: extrude.applyDraft,
    cancelDraft: extrude.cancelDraft,
    selectedFeatureId: extrude.selectedFeatureId,
    onSelectFeature: extrude.setSelectedFeatureId,
    hasExtrudeProfile: deps.hasExtrudeProfile,
  };
}

export function packModelSelectionProps(
  s: ReturnType<typeof useModelSubscriptions>,
  solids: readonly WorldSolidMesh[],
  toolPreview: ToolPreviewSpec | null,
  committedSolids: readonly WorldSolidMesh[],
) {
  return {
    selectEnabled: s.doc.activeSketchId === null && s.kernelStatus === 'ready',
    multi: s.multi,
    camera: s.camera,
    viewport: s.viewport,
    solids,
    toolPreview,
    committedSolids,
    baseMeshes: s.meshes,
    selectedSolids: s.selectedSolids,
    hoveredSolids: s.hoveredSolids,
    setHoveredSolids: s.setHoveredSolids,
    filters: s.filters,
    selectMode: s.selectMode,
    xray: s.xray,
    setSelectedSolids: s.setSelectedSolids,
    builtMeshes: s.preview ?? s.meshes,
    lastRebuild: s.lastResult,
    appMode: s.appMode,
    setAppMode: s.setAppMode,
    onSelectMode: s.onSelectMode,
    onToggleBodyMode: s.onToggleBodyMode,
    onToggleXray: s.onToggleXray,
    onToggleMulti: s.onToggleMulti,
  };
}

/** A picked ghost sketch (mt-12) becomes the Extrude's profile source, all its profiles on. */
function ghostPickOpenOptions(deps: {
  readonly doc: ProjectDocument;
  readonly runtime: AppRuntime;
  readonly ghostSketchIds: readonly NodeId[];
}): { readonly sketchId: NodeId; readonly ghostPick: true } | undefined {
  const picked = pickedGhostSketchForExtrude(
    deps.doc,
    deps.runtime.pickState.getSnapshot().pickedSketchIds,
    deps.ghostSketchIds,
  );
  return picked ? { sketchId: picked, ghostPick: true } : undefined;
}

export function packWorkspaceActions(deps: {
  readonly doc: ProjectDocument;
  readonly runtime: AppRuntime;
  readonly ghostSketchIds: readonly NodeId[];
  readonly features: ReturnType<typeof useModelSubscriptions>['features'];
  readonly extrude: ReturnType<typeof useExtrudeSession>;
  readonly setHoveredRegionId: (id: NodeId | null) => void;
  readonly revolve: RevolveSession;
  readonly hole: HoleSession;
  readonly fillet: FilletSession;
  readonly booleanSession: BooleanSession;
  readonly moveGizmo: MoveGizmoSession;
  readonly moveFieldOpenerRef: { current: ((key: MoveFieldKey) => void) | null };
}) {
  const {
    doc,
    features,
    extrude,
    setHoveredRegionId,
    revolve,
    hole,
    fillet,
    booleanSession,
    moveGizmo,
  } = deps;
  const cancelOtherTools = (keep?: 'revolve' | 'hole'): void => {
    moveGizmo.cancelMove();
    if (keep !== 'revolve') revolve.cancelDraft();
    if (keep !== 'hole') hole.cancelDraft();
    fillet.cancelDraft();
    booleanSession.cancelBoolean();
  };
  return {
    onEditFeature: (featureId: NodeId) => {
      editWorkspaceFeature(
        featureId,
        features,
        extrude,
        revolve,
        moveGizmo,
        booleanSession,
        fillet,
        (f) => {
          hole.openHole(f);
        },
        hole.cancelDraft,
      );
    },
    onExtrudeTap: () => {
      cancelOtherTools();
      setHoveredRegionId(null);
      extrude.openExtrude(undefined, ghostPickOpenOptions(deps));
    },
    onExtrudeSvgSketch: (target: { readonly sketchId: NodeId; readonly fileName: string }) => {
      cancelOtherTools();
      setHoveredRegionId(null);
      const node = doc.nodes[target.sketchId];
      const allRegionIds =
        node?.kind === 'sketch' ? summarizeSketchRegions(node).regionIds : undefined;
      extrude.openExtrude(undefined, {
        sketchId: target.sketchId,
        svgFileName: target.fileName,
        allRegionIds,
      });
    },
    onRevolveTap: () => {
      extrude.cancelDraft();
      cancelOtherTools('revolve');
      revolve.openRevolve(undefined, ghostPickOpenOptions(deps));
    },
    onHoleTap: () => {
      extrude.cancelDraft();
      cancelOtherTools('hole');
      hole.openHole();
    },
    bindMoveFieldOpener: (fn: (key: MoveFieldKey) => void) => {
      deps.moveFieldOpenerRef.current = fn;
    },
  };
}
