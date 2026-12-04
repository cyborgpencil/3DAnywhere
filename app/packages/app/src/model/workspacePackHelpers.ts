import type { NodeId, ProjectDocument } from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import type { MoveFieldKey, TimelineFeatureStatus } from '@3da/ui';
import type { BooleanSession } from '../boolean/useBooleanSession';
import type { HoleSession } from '../hole/useHoleSession';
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
  readonly committedSolids: readonly WorldSolidMesh[];
  readonly hasExtrudeProfile: boolean;
  readonly draftSketchOpen: boolean;
  readonly hasBodyExcept: (id: NodeId | null) => boolean;
  readonly canHole: boolean;
  readonly extrude: ReturnType<typeof useExtrudeSession>;
  readonly hole: HoleSession;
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

export function packWorkspaceActions(deps: {
  readonly features: ReturnType<typeof useModelSubscriptions>['features'];
  readonly extrude: ReturnType<typeof useExtrudeSession>;
  readonly hole: HoleSession;
  readonly booleanSession: BooleanSession;
  readonly moveGizmo: MoveGizmoSession;
  readonly moveFieldOpenerRef: { current: ((key: MoveFieldKey) => void) | null };
}) {
  const { features, extrude, hole, booleanSession, moveGizmo } = deps;
  return {
    onEditFeature: (featureId: NodeId) => {
      const feature = features.find((item) => item.id === featureId);
      if (!feature || feature.kind === 'move' || feature.kind === 'split') return;
      moveGizmo.cancelMove();
      if (feature.kind === 'boolean') {
        extrude.cancelDraft();
        hole.cancelDraft();
        booleanSession.openBoolean(feature);
        return;
      }
      if (feature.kind === 'hole') {
        extrude.cancelDraft();
        booleanSession.cancelBoolean();
        hole.openHole(feature);
        return;
      }
      hole.cancelDraft();
      booleanSession.cancelBoolean();
      extrude.openExtrude(feature);
    },
    onExtrudeTap: () => {
      moveGizmo.cancelMove();
      hole.cancelDraft();
      booleanSession.cancelBoolean();
      extrude.openExtrude();
    },
    onHoleTap: () => {
      moveGizmo.cancelMove();
      extrude.cancelDraft();
      booleanSession.cancelBoolean();
      hole.openHole();
    },
    bindMoveFieldOpener: (fn: (key: MoveFieldKey) => void) => {
      deps.moveFieldOpenerRef.current = fn;
    },
  };
}
