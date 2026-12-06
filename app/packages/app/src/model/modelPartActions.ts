import type { LeftRailPartAction, OpenMenuKind } from '@3da/ui';
import { BOOLEAN_FEATURE_MANIFEST } from '../../../features/boolean/src/manifest';
import { buildFilletTapActions } from '../fillet/filletScreenHelpers';
import { buildHoleTapActions } from '../hole/holeScreenHelpers';
import { buildPartRailActions } from '../manifest';
import type { MoveSession } from '../move/useMoveSession';
import { buildRevolveTapActions } from '../revolve/revolveScreenHelpers';
import type { SplitSession } from '../split/useSplitSession';
import type { useNumberPadControls } from '../useSketchNumberPad';
import type { ModelWorkspace } from './useModelWorkspace';

function createFeatureEditor(
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  split: SplitSession,
  setOpenMenu: (value: OpenMenuKind) => void,
) {
  return (featureId: string) => {
    pad.clearPad();
    split.cancelSplit();
    setOpenMenu('none');
    const feature = modelUi.timeline.features.find((item) => item.id === featureId);
    if (feature?.kind === 'split') {
      split.openSplit(feature);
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
      modelUi.hole.cancelDraft();
      modelUi.fillet.cancelDraft();
      modelUi.cancelRevolve();
      setOpenMenu('none');
      modelUi.booleanSession.openBoolean();
    },
  };
}

export function buildPartTapActions(
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  move: MoveSession,
  split: SplitSession,
  setOpenMenu: (value: OpenMenuKind) => void,
) {
  return {
    timeline: {
      ...modelUi.timeline,
      onEdit: createFeatureEditor(modelUi, pad, split, setOpenMenu),
    },
    onExtrudeTap: () => {
      pad.clearPad();
      move.cancel();
      split.cancelSplit();
      setOpenMenu('none');
      modelUi.onExtrudeTap();
    },
    onSplitTap: () => {
      pad.clearPad();
      move.cancel();
      modelUi.booleanSession.cancelBoolean();
      modelUi.hole.cancelDraft();
      modelUi.fillet.cancelDraft();
      modelUi.cancelRevolve();
      setOpenMenu('none');
      split.openSplit();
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
) {
  const tap = buildPartTapActions(modelUi, pad, move, split, setOpenMenu);
  const booleanAction = buildBooleanRailAction(modelUi, pad, move, split, setOpenMenu);
  const filletDraft = modelUi.fillet.draft;
  return {
    tap,
    booleanAction,
    editFeature: createFeatureEditor(modelUi, pad, split, setOpenMenu),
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
      split: {
        enabled: split.canSplit,
        active: split.open,
        onTap: tap.onSplitTap,
      },
    }),
  };
}
