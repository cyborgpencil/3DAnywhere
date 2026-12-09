import type {
  LeftRailPartAction,
  OpenMenuKind,
  SelectionFilterState,
  TimelineStripProps,
} from '@3da/ui';
import { BOOLEAN_FEATURE_MANIFEST } from '../../../features/boolean/src/manifest';
import { buildFilletTapActions } from '../fillet/filletScreenHelpers';
import { buildHoleTapActions } from '../hole/holeScreenHelpers';
import { buildPartRailActions } from '../manifest';
import type { MoveSession } from '../move/useMoveSession';
import type { PatternSession } from '../pattern/usePatternSession';
import { buildRevolveTapActions } from '../revolve/revolveScreenHelpers';
import { isSolidExtraFeature, type SolidToolsSession } from '../solid-tools/useSolidToolsSession';
import type { SplitSession } from '../split/useSplitSession';
import type { useNumberPadControls } from '../useSketchNumberPad';
import type { ModelWorkspace } from './useModelWorkspace';

export const BODY_ONLY_FILTERS: SelectionFilterState = { body: true, face: false, edge: false };
export const FACE_ONLY_FILTERS: SelectionFilterState = { body: false, face: true, edge: false };
export const EDGE_ONLY_FILTERS: SelectionFilterState = { body: false, face: false, edge: true };

export function buildTimelineStripProps(v: {
  readonly features: TimelineStripProps['features'];
  readonly rollback: TimelineStripProps['rollback'];
  readonly selectedFeatureId: TimelineStripProps['selectedFeatureId'];
  readonly editingFeatureId?: TimelineStripProps['editingFeatureId'];
  readonly featureStatuses?: TimelineStripProps['featureStatuses'];
  readonly onSelectFeature: TimelineStripProps['onSelect'];
  readonly onEditFeature: TimelineStripProps['onEdit'];
  readonly onSuppress: TimelineStripProps['onSuppress'];
  readonly onRollbackAfter: TimelineStripProps['onRollbackAfter'];
  readonly onMove: TimelineStripProps['onMove'];
}): TimelineStripProps {
  return {
    features: v.features,
    rollback: v.rollback,
    selectedFeatureId: v.selectedFeatureId,
    editingFeatureId: v.editingFeatureId,
    featureStatuses: v.featureStatuses,
    onSelect: v.onSelectFeature,
    onEdit: v.onEditFeature,
    onSuppress: v.onSuppress,
    onRollbackAfter: v.onRollbackAfter,
    onMove: v.onMove,
  };
}

export function selectionBarShown(v: {
  readonly filterVisible: boolean;
  readonly draft: unknown;
  readonly revolve: { readonly open: boolean };
  readonly moveGizmo: { readonly open: boolean };
  readonly hole: { readonly open: boolean };
  readonly bridge?: { readonly open: boolean } | undefined;
  readonly fillet: { readonly draft: unknown };
}): boolean {
  return (
    v.filterVisible &&
    v.draft === null &&
    !v.revolve.open &&
    !v.moveGizmo.open &&
    !v.hole.open &&
    !v.bridge?.open &&
    v.fillet.draft === null
  );
}

function createFeatureEditor(
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  move: MoveSession,
  split: SplitSession,
  pattern: PatternSession | undefined,
  solidTools: SolidToolsSession | undefined,
  setOpenMenu: (value: OpenMenuKind) => void,
) {
  return (featureId: string) => {
    pad.clearPad();
    move.cancel();
    split.cancelSplit();
    pattern?.cancelPattern();
    solidTools?.cancel();
    setOpenMenu('none');
    const feature = modelUi.timeline.features.find((item) => item.id === featureId);
    if (feature?.kind === 'move') {
      if (feature.targetKind === 'solid') {
        modelUi.timeline.onEdit(featureId);
        return;
      }
      modelUi.moveGizmo.cancelMove();
      modelUi.cancelExtrude();
      modelUi.cancelRevolve();
      modelUi.fillet.cancelDraft();
      modelUi.hole.cancelDraft();
      modelUi.bridge.cancelDraft();
      modelUi.booleanSession.cancelBoolean();
      move.openEdit(feature);
      return;
    }
    if (feature?.kind === 'split') {
      split.openSplit(feature);
      return;
    }
    if (feature?.kind === 'linear-pattern') {
      pattern?.openPattern(feature);
      return;
    }
    if (solidTools && isSolidExtraFeature(feature)) {
      solidTools.openFeature(feature);
      return;
    }
    modelUi.timeline.onEdit(featureId);
  };
}

function buildBooleanRailAction(
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  move: MoveSession,
  split: SplitSession,
  pattern: PatternSession | undefined,
  solidTools: SolidToolsSession | undefined,
  setOpenMenu: (value: OpenMenuKind) => void,
): LeftRailPartAction {
  return {
    id: 'boolean',
    label: BOOLEAN_FEATURE_MANIFEST.label,
    icon: 'boolean' as const,
    shortcut: BOOLEAN_FEATURE_MANIFEST.key.label,
    disabledReason: BOOLEAN_FEATURE_MANIFEST.disabledReason,
    enabled: modelUi.booleanSession.canOpen,
    active: modelUi.booleanSession.open,
    onTap: () => {
      pad.clearPad();
      move.cancel();
      split.cancelSplit();
      pattern?.cancelPattern();
      solidTools?.cancel();
      modelUi.hole.cancelDraft();
      modelUi.bridge.cancelDraft();
      modelUi.fillet.cancelDraft();
      modelUi.cancelRevolve();
      setOpenMenu('none');
      modelUi.booleanSession.openBoolean();
    },
  };
}

function resolveEditingFeatureId(
  modelUi: ModelWorkspace,
  move: MoveSession,
  split: SplitSession,
  pattern?: PatternSession,
): string | null {
  return (
    modelUi.moveGizmo.editingFeatureId ??
    move.editingFeatureId ??
    split.editingFeatureId ??
    pattern?.editingFeatureId ??
    modelUi.fillet.editingFeatureId ??
    modelUi.hole.editingFeatureId ??
    modelUi.bridge.editingFeatureId ??
    modelUi.booleanSession.editingFeatureId ??
    modelUi.toolSessions.extrude.editingFeatureId ??
    modelUi.toolSessions.revolve.editingFeatureId ??
    null
  );
}

export function buildPartTapActions(
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  move: MoveSession,
  split: SplitSession,
  setOpenMenu: (value: OpenMenuKind) => void,
  pattern?: PatternSession,
  solidTools?: SolidToolsSession,
) {
  const editingFeatureId = resolveEditingFeatureId(modelUi, move, split, pattern);
  const onEdit = createFeatureEditor(modelUi, pad, move, split, pattern, solidTools, setOpenMenu);
  return {
    timeline: {
      ...modelUi.timeline,
      editingFeatureId,
      onEdit,
    },
    onExtrudeTap: () => {
      pad.clearPad();
      move.cancel();
      split.cancelSplit();
      pattern?.cancelPattern();
      solidTools?.cancel();
      setOpenMenu('none');
      modelUi.onExtrudeTap();
    },
    onSplitTap: () => {
      pad.clearPad();
      move.cancel();
      pattern?.cancelPattern();
      solidTools?.cancel();
      modelUi.booleanSession.cancelBoolean();
      modelUi.hole.cancelDraft();
      modelUi.bridge.cancelDraft();
      modelUi.fillet.cancelDraft();
      modelUi.cancelRevolve();
      setOpenMenu('none');
      split.openSplit();
    },
    onPatternTap: () => {
      pad.clearPad();
      move.cancel();
      split.cancelSplit();
      solidTools?.cancel();
      modelUi.booleanSession.cancelBoolean();
      modelUi.hole.cancelDraft();
      modelUi.bridge.cancelDraft();
      modelUi.fillet.cancelDraft();
      modelUi.cancelRevolve();
      setOpenMenu('none');
      pattern?.openPattern();
    },
    onBridgeTap: () => {
      pad.clearPad();
      move.cancel();
      split.cancelSplit();
      pattern?.cancelPattern();
      solidTools?.cancel();
      setOpenMenu('none');
      modelUi.onBridgeTap();
    },
    ...buildRevolveTapActions(modelUi, pad, move, split, setOpenMenu),
    ...buildHoleTapActions(modelUi, pad, move, split, setOpenMenu),
    ...buildFilletTapActions(modelUi, pad, move, split, setOpenMenu),
  };
}

export function buildModelPartActions(
  canExtrude: boolean,
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  move: MoveSession,
  split: SplitSession,
  setOpenMenu: (value: OpenMenuKind) => void,
  pattern?: PatternSession,
  solidTools?: SolidToolsSession,
) {
  const tap = buildPartTapActions(modelUi, pad, move, split, setOpenMenu, pattern, solidTools);
  const booleanAction = buildBooleanRailAction(
    modelUi,
    pad,
    move,
    split,
    pattern,
    solidTools,
    setOpenMenu,
  );
  const filletDraft = modelUi.fillet.draft;
  return {
    tap,
    booleanAction,
    editFeature: tap.timeline.onEdit,
    partActions: buildPartRailActions({
      extrude: {
        enabled: canExtrude || modelUi.hasExtrudeProfile,
        active: modelUi.extrudeToolActive,
        onTap: tap.onExtrudeTap,
      },
      revolve: {
        enabled: modelUi.hasRevolveProfile,
        active: modelUi.revolveOpen,
        onTap: tap.onRevolveTap,
      },
      fillet: {
        enabled: modelUi.canFillet,
        active: filletDraft?.mode === 'fillet',
        onTap: tap.onFilletTap,
      },
      chamfer: {
        enabled: modelUi.canFillet,
        active: filletDraft?.mode === 'chamfer',
        onTap: tap.onChamferTap,
      },
      hole: {
        enabled: modelUi.canHole,
        active: modelUi.holeOpen,
        onTap: tap.onHoleTap,
      },
      boolean: booleanAction,
      bridge: {
        enabled: modelUi.bridge.canOpen,
        active: modelUi.bridge.open,
        onTap: tap.onBridgeTap,
      },
      split: {
        enabled: split.canSplit,
        active: split.open,
        onTap: tap.onSplitTap,
      },
      shell: {
        enabled: Boolean(solidTools?.canShell),
        active: Boolean(solidTools?.shellActive),
        onTap: () => {
          pad.clearPad();
          setOpenMenu('none');
          solidTools?.openTool('shell');
        },
      },
      pattern: {
        enabled: Boolean(pattern?.canPattern),
        active: Boolean(pattern?.open),
        onTap: tap.onPatternTap,
      },
    }),
  };
}
