import type { NodeId, ProjectDocument } from '@3da/core';
import type { ToolPreviewSpec, WorldSolidMesh } from '@3da/render';
import type { MoveFieldKey, TimelineFeatureStatus } from '@3da/ui';
import type { BooleanSession } from '../boolean/useBooleanSession';
import type { FilletSession } from '../fillet/useFilletSession';
import { editWorkspaceFeature } from '../fillet/filletWorkspaceHelpers';
import type { HoleSession } from '../hole/useHoleSession';
import type { RevolveSession } from '../revolve/useRevolveSession';
import type { AppRuntime } from '../runtime';
import type { ExtrudeHandleBinding } from './ExtrudeHandleChrome';
import { extrudeHandleAxis } from './extrudeHandle';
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
  readonly hasRevolveProfile: boolean;
  readonly draftSketchOpen: boolean;
  readonly hasBodyExcept: (id: NodeId | null) => boolean;
  readonly canHole: boolean;
  readonly extrude: ReturnType<typeof useExtrudeSession>;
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

export function packExtrudeBindings(
  deps: PackWorkspaceDeps,
  sketchIsOpenFn: (runtime: AppRuntime, sketchId: NodeId | null) => boolean,
) {
  const { runtime, s, features, extrude } = deps;
  return {
    draft: extrude.draft,
    openSketch: extrude.draft
      ? sketchIsOpenFn(runtime, extrude.draft.sketchId)
      : deps.draftSketchOpen,
    hasExistingBody: deps.hasBodyExcept(extrude.editingFeatureId),
    editingName: features.find((feature) => feature.id === extrude.editingFeatureId)?.name,
    extrudeHandle: bindExtrudeHandle(s.doc, extrude),
    canApply:
      deps.hasExtrudeProfile && (extrude.draft?.distanceMm ?? 0) > 0 && s.kernelStatus === 'ready',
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

export function packWorkspaceActions(deps: {
  readonly features: ReturnType<typeof useModelSubscriptions>['features'];
  readonly extrude: ReturnType<typeof useExtrudeSession>;
  readonly revolve: RevolveSession;
  readonly hole: HoleSession;
  readonly fillet: FilletSession;
  readonly booleanSession: BooleanSession;
  readonly moveGizmo: MoveGizmoSession;
  readonly moveFieldOpenerRef: { current: ((key: MoveFieldKey) => void) | null };
}) {
  const { features, extrude, revolve, hole, fillet, booleanSession, moveGizmo } = deps;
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
      moveGizmo.cancelMove();
      revolve.cancelDraft();
      hole.cancelDraft();
      fillet.cancelDraft();
      booleanSession.cancelBoolean();
      extrude.openExtrude();
    },
    onRevolveTap: () => {
      moveGizmo.cancelMove();
      extrude.cancelDraft();
      hole.cancelDraft();
      fillet.cancelDraft();
      booleanSession.cancelBoolean();
      revolve.openRevolve();
    },
    onHoleTap: () => {
      moveGizmo.cancelMove();
      extrude.cancelDraft();
      revolve.cancelDraft();
      fillet.cancelDraft();
      booleanSession.cancelBoolean();
      hole.openHole();
    },
    bindMoveFieldOpener: (fn: (key: MoveFieldKey) => void) => {
      deps.moveFieldOpenerRef.current = fn;
    },
  };
}
