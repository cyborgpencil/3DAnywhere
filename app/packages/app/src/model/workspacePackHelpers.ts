import {
  isFeatureEnabled,
  reorderFeatureCommand,
  setRollbackCommand,
  suppressFeatureCommand,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { ModelSelectionRef, ToolPreviewSpec, WorldSolidMesh } from '@3da/render';
import type { MoveFieldKey, TimelineFeatureStatus } from '@3da/ui';
import { isNodeShown } from '../../../features/3d-view/src/outliner';
import { summarizeSketchRegions } from '../../../features/svg-outputs/src/index';
import type { BooleanSession } from '../boolean/useBooleanSession';
import type { BridgeSession } from '../bridge/useBridgeSession';
import type { FilletSession } from '../fillet/useFilletSession';
import { editWorkspaceFeature } from '../fillet/filletWorkspaceHelpers';
import type { HoleSession } from '../hole/useHoleSession';
import { getLoadedRevolveFeature } from '../revolve/revolveLoader';
import { buildRevolvePickState } from '../revolve/revolveGhostBinding';
import type { RevolveSession } from '../revolve/useRevolveSession';
import type { AppRuntime } from '../runtime';
import type { ExtrudeHandleBinding } from './ExtrudeHandleChrome';
import { extrudeHandleAxis } from './extrudeHandle';
import { buildExtrudeRegionState } from './extrudeSelectionHelpers';
import {
  listExtrudeTargetBodyOptions,
  resolveDefaultExtrudeTargetBodyId,
} from './extrudeSketchOptions';
import {
  buildGhostCurveSources,
  ghostCurveHoverKey,
  parseGhostCurveHoverKey,
  type GhostCurvePickBinding,
} from './ghostCurvePick';
import {
  draftPatchForGhostPick,
  ghostHoverKey,
  ghostProfileSources,
  parseGhostHoverKey,
  pickedGhostSketchForExtrude,
  sketchRegions,
  type GhostProfilePickBinding,
} from './ghostProfilePick';
import { resolveSelectedPartSketchId } from './partSketchInput';
import type { useExtrudeSession } from './useExtrudeSession';
import type { useModelSubscriptions } from './useModelSubscriptions';
import type { MoveGizmoSession } from './useMoveGizmoSession';

export type PackWorkspaceDeps = {
  readonly runtime: AppRuntime;
  readonly s: ReturnType<typeof useModelSubscriptions>;
  readonly features: ReturnType<typeof useModelSubscriptions>['features'];
  readonly solids: readonly WorldSolidMesh[];
  readonly allSolids: readonly WorldSolidMesh[];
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
  readonly snapEnabled: boolean;
  readonly revolve: RevolveSession;
  readonly hole: HoleSession;
  readonly bridge: BridgeSession;
  readonly fillet: FilletSession;
  readonly moveGizmo: MoveGizmoSession;
  readonly booleanSession: BooleanSession;
  readonly moveFieldOpenerRef: { current: ((key: MoveFieldKey) => void) | null };
};

export function canUseHoleFeature(
  solids: readonly WorldSolidMesh[],
  features: ReturnType<typeof useModelSubscriptions>['features'],
): boolean {
  return solids.length > 0 || features.some((f) => !f.suppressed && f.kind !== 'move');
}

export function collectVisibleExtrudableSketches(
  doc: ProjectDocument,
  checkSketch: (id: NodeId) => boolean,
): NodeId[] {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  return comp.childIds.filter((id) => isNodeShown(doc, id) && checkSketch(id));
}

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
  built?: Parameters<typeof extrudeHandleAxis>[2],
): ExtrudeHandleBinding | null {
  const draft = extrude.draft;
  if (draft === null) return null;
  const axis = extrudeHandleAxis(doc, draft, built);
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
      extrude.updateDraft({ allVisibleSketches: false, ...draftPatchForGhostPick(hit) });
    },
  };
}

function buildGhostCurveBinding(deps: PackWorkspaceDeps): GhostCurvePickBinding | undefined {
  const { s, extrude, hoveredRegionId, setHoveredRegionId } = deps;
  const draft = extrude.draft;
  if (!draft || extrude.editingFeatureId !== null) return undefined;
  if (!draft.allVisibleSketches || draft.pickFilter !== 'curves') return undefined;
  const sources = buildGhostCurveSources(s.doc, deps.ghostSketchIds, s.lastResult);
  if (sources.length === 0) return undefined;
  return {
    sources,
    hovered: parseGhostCurveHoverKey(hoveredRegionId),
    onHover: (hit) => {
      setHoveredRegionId(hit ? ghostCurveHoverKey(hit) : null);
    },
    onPick: (hit) => {
      setHoveredRegionId(null);
      extrude.updateDraft({
        allVisibleSketches: false,
        sketchId: hit.sketchId,
        pickFilter: 'curves',
        curveIds: [hit.curveId],
        ghostPick: false,
      });
    },
  };
}

function packExtrudeTargetProps(deps: PackWorkspaceDeps, sketchId: NodeId | undefined) {
  const targetBodyOptions = listExtrudeTargetBodyOptions(
    deps.s.doc,
    deps.features,
    deps.committedSolids,
    deps.extrude.editingFeatureId,
  );
  const pickedId = deps.extrude.draft?.targetBodyIds.find((id) =>
    targetBodyOptions.some((opt) => opt.id === id),
  );
  const selectedTargetBodyId =
    pickedId ?? resolveDefaultExtrudeTargetBodyId(deps.s.doc, sketchId, targetBodyOptions);
  return {
    extrudeTargetBodyOptions: targetBodyOptions,
    extrudeSelectedTargetBodyId: selectedTargetBodyId,
    onSelectExtrudeTargetBody: (bodyId: string): void => {
      deps.extrude.updateDraft({ targetBodyIds: bodyId ? [bodyId] : [] });
    },
  };
}

export function packExtrudeBindings(
  deps: PackWorkspaceDeps,
  sketchIsOpenFn: (runtime: AppRuntime, sketchId: NodeId | null) => boolean,
) {
  const { runtime, s, features, extrude } = deps;
  const ghosts = buildGhostBinding(deps);
  const ghostCurves = buildGhostCurveBinding(deps);
  const regionState = buildExtrudeRegionState({
    s,
    features,
    extrude,
    hoveredRegionId: deps.hoveredRegionId,
    setHoveredRegionId: deps.setHoveredRegionId,
    ghostSketchIds: deps.ghostSketchIds,
    hasBodyExcept: deps.hasBodyExcept,
    ghosts,
    ghostCurves,
  });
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
  const targetProps = packExtrudeTargetProps(deps, extrude.draft?.sketchId);
  return {
    draft: extrude.draft,
    openSketch:
      extrude.draft?.pickFilter === 'curves' ||
      (extrude.draft ? sketchIsOpenFn(runtime, extrude.draft.sketchId) : deps.draftSketchOpen),
    hasExistingBody: deps.hasBodyExcept(extrude.editingFeatureId),
    editingName: features.find((feature) => feature.id === extrude.editingFeatureId)?.name,
    extrudeHeaderSubtitle: regionState.headerSubtitle,
    extrudeRegionMode: regionState.regionMode,
    onExtrudeRegionMode: regionState.onRegionMode,
    extrudeRegionPick: revolvePick.binding ?? regionState.regionPick,
    revolveProfileHint: revolvePick.hint,
    extrudeProfileLabel: regionState.profileLabel,
    extrudeProfileHint: regionState.profileHint,
    extrudeSketchOptions: regionState.sketchOptions,
    onSelectExtrudeSketch: regionState.onSelectSketch,
    extrudePickFilter: regionState.pickFilter,
    extrudeFilterAvailability: regionState.filterAvailability,
    onExtrudePickFilter: regionState.onPickFilter,
    extrudePickedSummary: regionState.pickedSummary,
    extrudePickedChips: regionState.pickedChips,
    onRemoveExtrudePickedChip: regionState.onRemovePickedChip,
    ...targetProps,
    extrudeHandle: bindExtrudeHandle(s.doc, extrude, s.lastResult),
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
  allSolids: readonly WorldSolidMesh[],
) {
  return {
    selectEnabled:
      s.doc.activeSketchId === null && s.appMode !== 'sketch' && s.kernelStatus === 'ready',
    multi: s.multi,
    camera: s.camera,
    viewport: s.viewport,
    solids,
    allSolids,
    toolPreview,
    committedSolids,
    baseMeshes: s.meshes,
    selectedSolids: s.selectedSolids,
    hoveredSolids: s.hoveredSolids,
    setHoveredSolids: s.setHoveredSolids,
    viewportClearSeq: s.viewportClearSeq,
    notifyViewportClear: s.notifyViewportClear,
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

/** A selected or picked sketch becomes the Extrude / Revolve default input. */
function ghostPickOpenOptions(deps: {
  readonly doc: ProjectDocument;
  readonly runtime: AppRuntime;
  readonly ghostSketchIds: readonly NodeId[];
  readonly selectedSolids?: readonly ModelSelectionRef[] | undefined;
}): { readonly sketchId: NodeId; readonly ghostPick?: true | undefined } | undefined {
  if (isFeatureEnabled('partSketchInputs')) {
    const selected = resolveSelectedPartSketchId({
      doc: deps.doc,
      selectedSolids: deps.selectedSolids ?? [],
      pickedSketchIds: deps.runtime.pickState.getSnapshot().pickedSketchIds,
    });
    if (selected) {
      const hasClosed = sketchRegions(deps.doc, selected).length > 0;
      return hasClosed ? { sketchId: selected, ghostPick: true } : { sketchId: selected };
    }
  }
  const picked = pickedGhostSketchForExtrude(
    deps.doc,
    deps.runtime.pickState.getSnapshot().pickedSketchIds,
    deps.ghostSketchIds,
  );
  return picked ? { sketchId: picked, ghostPick: true } : undefined;
}

function cancelPartEditTools(
  deps: {
    readonly moveGizmo: MoveGizmoSession;
    readonly revolve: RevolveSession;
    readonly hole: HoleSession;
    readonly bridge: BridgeSession;
    readonly fillet: FilletSession;
    readonly booleanSession: BooleanSession;
  },
  keep?: 'revolve' | 'hole' | 'bridge',
): void {
  deps.moveGizmo.cancelMove();
  if (keep !== 'revolve') deps.revolve.cancelDraft();
  if (keep !== 'hole') deps.hole.cancelDraft();
  if (keep !== 'bridge') deps.bridge.cancelDraft();
  deps.fillet.cancelDraft();
  deps.booleanSession.cancelBoolean();
}

function openSvgSketchExtrude(
  doc: ProjectDocument,
  extrude: ReturnType<typeof useExtrudeSession>,
  target: { readonly sketchId: NodeId; readonly fileName: string },
): void {
  const node = doc.nodes[target.sketchId];
  const allRegionIds = node?.kind === 'sketch' ? summarizeSketchRegions(node).regionIds : undefined;
  extrude.openExtrude(undefined, {
    sketchId: target.sketchId,
    svgFileName: target.fileName,
    allRegionIds,
  });
}

function handleWorkspaceEditFeature(
  deps: {
    readonly features: ReturnType<typeof useModelSubscriptions>['features'];
    readonly extrude: ReturnType<typeof useExtrudeSession>;
    readonly revolve: RevolveSession;
    readonly hole: HoleSession;
    readonly bridge: BridgeSession;
    readonly fillet: FilletSession;
    readonly booleanSession: BooleanSession;
    readonly moveGizmo: MoveGizmoSession;
  },
  featureId: NodeId,
): void {
  const openHole = (f: Parameters<typeof deps.hole.openHole>[0]) => {
    deps.hole.openHole(f);
  };
  editWorkspaceFeature(
    featureId,
    deps.features,
    deps.extrude,
    deps.revolve,
    deps.moveGizmo,
    deps.booleanSession,
    deps.fillet,
    openHole,
    deps.hole.cancelDraft,
    deps.bridge.openBridge,
    deps.bridge.cancelDraft,
    deps.hole.editingFeatureId,
    deps.bridge.draft?.editingFeatureId ?? null,
  );
}

export function packWorkspaceActions(deps: {
  readonly doc: ProjectDocument;
  readonly runtime: AppRuntime;
  readonly s: Pick<ReturnType<typeof useModelSubscriptions>, 'selectedSolids'>;
  readonly ghostSketchIds: readonly NodeId[];
  readonly features: ReturnType<typeof useModelSubscriptions>['features'];
  readonly extrude: ReturnType<typeof useExtrudeSession>;
  readonly setHoveredRegionId: (id: NodeId | null) => void;
  readonly revolve: RevolveSession;
  readonly hole: HoleSession;
  readonly bridge: BridgeSession;
  readonly fillet: FilletSession;
  readonly booleanSession: BooleanSession;
  readonly moveGizmo: MoveGizmoSession;
  readonly moveFieldOpenerRef: { current: ((key: MoveFieldKey) => void) | null };
}) {
  const { doc, extrude, setHoveredRegionId, revolve, hole, bridge } = deps;
  return {
    onEditFeature: (featureId: NodeId) => {
      handleWorkspaceEditFeature(deps, featureId);
    },
    onExtrudeTap: () => {
      cancelPartEditTools(deps);
      setHoveredRegionId(null);
      extrude.openExtrude(
        undefined,
        ghostPickOpenOptions({ ...deps, selectedSolids: deps.s.selectedSolids }),
      );
    },
    onExtrudeSvgSketch: (target: { readonly sketchId: NodeId; readonly fileName: string }) => {
      cancelPartEditTools(deps);
      setHoveredRegionId(null);
      openSvgSketchExtrude(doc, extrude, target);
    },
    onRevolveTap: () => {
      extrude.cancelDraft();
      cancelPartEditTools(deps, 'revolve');
      const opts = ghostPickOpenOptions({ ...deps, selectedSolids: deps.s.selectedSolids });
      revolve.openRevolve(
        undefined,
        opts?.ghostPick ? { sketchId: opts.sketchId, ghostPick: true } : undefined,
      );
    },
    onHoleTap: () => {
      extrude.cancelDraft();
      cancelPartEditTools(deps, 'hole');
      hole.openHole();
    },
    onBridgeTap: () => {
      extrude.cancelDraft();
      cancelPartEditTools(deps, 'bridge');
      bridge.openBridge();
    },
    bindMoveFieldOpener: (fn: (key: MoveFieldKey) => void) => {
      deps.moveFieldOpenerRef.current = fn;
    },
  };
}

export function bindTimeline(runtime: AppRuntime, componentId: NodeId, featureCount: number) {
  return {
    onSuppress: (featureId: NodeId, suppressed: boolean) => {
      runtime.store.dispatch(suppressFeatureCommand(componentId, featureId, suppressed));
    },
    onRollbackAfter: (featureId: NodeId | null) => {
      runtime.store.dispatch(
        setRollbackCommand(
          componentId,
          featureId === null ? { mode: 'end' } : { mode: 'after', featureId },
        ),
      );
    },
    onSetRollback: (rollback: Parameters<typeof setRollbackCommand>[1]) => {
      runtime.store.dispatch(setRollbackCommand(componentId, rollback));
    },
    onMove: (featureId: NodeId, direction: -1 | 1) => {
      const features = runtime.store.getDocument().nodes[componentId];
      const list = features?.kind === 'component' ? features.features : [];
      const from = list.findIndex((item) => item.id === featureId);
      const to = from + direction;
      if (from < 0 || to < 0 || to >= featureCount) return;
      runtime.store.dispatch(reorderFeatureCommand(componentId, featureId, to));
    },
  };
}

export function componentHasBodyExcept(
  doc: ProjectDocument,
  importedCount: number,
  excludeFeatureId: NodeId | null,
): boolean {
  return (
    importedCount > 0 ||
    Object.values(doc.nodes).some(
      (node) =>
        node.kind === 'body' &&
        node.parentId === doc.activeComponentId &&
        node.sourceFeatureId !== excludeFeatureId,
    )
  );
}
