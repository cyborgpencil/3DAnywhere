import { createElement, Fragment, type ReactElement, type ReactNode } from 'react';
import { parseNumberPadValue, type OpenMenuKind, type SketchScreenProps } from '@3da/ui';
import { BOOLEAN_FEATURE_MANIFEST } from '../../../features/boolean/src/manifest';
import type { ProjectFilesWorkspace } from '../files/useProjectFiles';
import type { MachineExportSession } from '../machine/useMachineExport';
import type { MoveSession } from '../move/useMoveSession';
import type { OutlinerWorkspace } from '../outliner/useOutliner';
import type { SplitSession } from '../split/useSplitSession';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge, useNumberPadControls } from '../useSketchNumberPad';
import { createFilletNumberPadBridge, isFilletFieldKey } from '../fillet/filletNumberPad';
import {
  buildFilletChrome,
  buildFilletTapActions,
  chamferHasSecondField,
  computeFilletPillHint,
} from '../fillet/filletScreenHelpers';
import {
  createExtrudeNumberPadBridge,
  EXTRUDE_DISTANCE_KEY,
  EXTRUDE_THICKNESS_KEY,
} from './extrudeNumberPad';
import { createHoleNumberPadBridge } from '../hole/holeNumberPad';
import { buildHoleChromeAndHint, buildHoleTapActions } from '../hole/holeScreenHelpers';
import { createMoveNumberPadBridge, isMoveFieldKey, isMovePadInvalid } from './moveNumberPad';
import {
  buildRevolveChrome,
  buildRevolveTapActions,
  isEditingRevolvePad,
  revolveHasSecondField,
} from '../revolve/revolveScreenHelpers';
import { createRevolveNumberPadBridge } from '../revolve/revolveNumberPad';
import type { GhostPickBinding } from './ghostPick';
import type { ModelWorkspace } from './useModelWorkspace';

function fileMenuWithSearch(
  files: ProjectFilesWorkspace,
  setOpenMenu: (value: OpenMenuKind) => void,
  onExportMachine?: () => void,
): ProjectFilesWorkspace['fileMenu'] {
  return {
    ...files.fileMenu,
    ...(onExportMachine
      ? {
          onExportMachine: () => {
            setOpenMenu('none');
            onExportMachine();
          },
        }
      : {}),
    onCommandSearch: () => {
      setOpenMenu('command-search');
    },
  };
}

/** Builds Extrude, Revolve, and Move custom NumberPad bridges for the active model workspace. */
export function buildModelNumberPadBridges(
  modelUi: ModelWorkspace,
  runtime: AppRuntime,
): readonly CustomNumberPadBridge[] {
  return [
    createExtrudeNumberPadBridge({
      isOpen: () => modelUi.extrudeOpen,
      getDraft: () => modelUi.draft,
      isOpenSketch: () => modelUi.openSketch,
      getUnits: () => runtime.store.getDocument().units,
      updateDraft: modelUi.updateExtrudeDraft,
    }),
    createRevolveNumberPadBridge({
      isOpen: () => modelUi.revolveOpen,
      getDraft: () => modelUi.revolveDraft,
      updateDraft: modelUi.updateRevolveDraft,
    }),
    createMoveNumberPadBridge({
      isOpen: () => modelUi.moveGizmo.open,
      getDeltaMm: modelUi.moveGizmo.getDeltaMm,
      getUnits: () => runtime.store.getDocument().units,
      updateDeltaMm: modelUi.moveGizmo.updateDeltaMm,
    }),
    createHoleNumberPadBridge({
      isOpen: () => modelUi.holeOpen,
      getDraft: () => modelUi.hole.draft,
      getSelectedPointIndex: () => modelUi.hole.selectedPointIndex,
      getUnits: () => runtime.store.getDocument().units,
      updateDraft: modelUi.hole.updateDraft,
      updatePointCoord: modelUi.hole.updatePointCoord,
    }),
    createFilletNumberPadBridge({
      isOpen: () => modelUi.fillet.draft !== null,
      getDraft: () => modelUi.fillet.draft,
      getUnits: () => runtime.store.getDocument().units,
      updateDraft: modelUi.fillet.updateDraft,
    }),
  ];
}

function buildModelPadShared(
  pad: ReturnType<typeof useNumberPadControls>,
  showToggleButton: boolean,
) {
  const padState = pad.padState;
  return {
    padState,
    editingFieldKey: padState?.fieldKey ?? null,
    editingBuffer: padState?.buffer ?? '',
    showKeypadButton: showToggleButton,
    padVisible: pad.padVisible,
    onTogglePad: pad.togglePadVisible,
    onPadKey: pad.handlePadKey,
    onPadNext: pad.handlePadNext,
    onPadDone: pad.handlePadDone,
  };
}

function buildExtrudeAndMoveChrome(
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  showToggleButton: boolean,
) {
  const { padState, ...shared } = buildModelPadShared(pad, showToggleButton);
  const editingExtrudePad =
    padState !== null &&
    (padState.fieldKey === EXTRUDE_DISTANCE_KEY || padState.fieldKey === EXTRUDE_THICKNESS_KEY);
  const editingRevolvePad = padState !== null && isEditingRevolvePad(padState.fieldKey);
  const editingMovePad = padState !== null && isMoveFieldKey(padState.fieldKey);
  const editingFilletPad = padState !== null && isFilletFieldKey(padState.fieldKey);
  const padInvalid =
    editingExtrudePad && parseNumberPadValue(padState.buffer, padState.min, padState.max) === null;
  return {
    editingExtrudePad,
    editingRevolvePad,
    editingMovePad,
    editingFilletPad,
    extrudeChrome: modelUi.renderChrome({
      ...shared,
      padInvalid,
      onOpenField: (key) => {
        pad.openField(key);
      },
      onApplyWithPad: () => {
        pad.flushPad();
        modelUi.applyExtrude();
      },
      onCancelWithPad: () => {
        pad.clearPad();
        modelUi.cancelExtrude();
      },
    }),
    revolveChrome: buildRevolveChrome(modelUi, pad, showToggleButton),
    moveChrome: modelUi.renderMovePanel({
      ...shared,
      padInvalid: isMovePadInvalid(padState),
      onOpenField: (key) => {
        pad.openField(key);
      },
      onApplyWithPad: () => {
        pad.flushPad();
        modelUi.moveGizmo.applyMove();
      },
      onCancelWithPad: () => {
        pad.clearPad();
        modelUi.moveGizmo.cancelMove();
      },
    }),
    filletChrome: buildFilletChrome(modelUi, pad, showToggleButton),
  };
}

/** Gizmo pill text, named like the Move card's ("Extrude 1 · Move · ..."). */
function gizmoHint(selectionName: string, detail: string): string {
  return selectionName === '' ? `Move · ${detail}` : `${selectionName} · Move · ${detail}`;
}

/**
 * One Move entry point (merge guess): with solids selected in Part / 3D view (no active
 * sketch) `G` / rail Move opens the 3D gizmo; anything else (whole sketches, sketch entities,
 * planes, Outliner / Features picks) opens the Move card. Both commit through `applyMoveDelta`.
 */
export function routeMoveStart(modelUi: ModelWorkspace, move: MoveSession): void {
  if (modelUi.moveGizmo.open) {
    modelUi.moveGizmo.cancelMove();
    return;
  }
  if (move.open) {
    move.cancel();
    return;
  }
  if (modelUi.moveGizmo.canMove) modelUi.moveGizmo.toggleMove();
  else move.start();
}

/** Builds Move keyboard/shortcut action hooks for useRuntimeActionHooks (gizmo or Move card). */
export function buildMoveActionBindings(
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  setOpenMenu: (value: OpenMenuKind) => void,
  move: MoveSession,
) {
  const gizmoOpen = modelUi.moveGizmo.open;
  return {
    moveOpen: gizmoOpen || move.open,
    canApplyMove: !isMovePadInvalid(pad.padState),
    applyMove: () => {
      pad.flushPad();
      if (gizmoOpen) modelUi.moveGizmo.applyMove();
      else move.apply();
    },
    cancelMove: () => {
      pad.clearPad();
      if (gizmoOpen) modelUi.moveGizmo.cancelMove();
      else move.cancel();
    },
    onMoveTap: () => {
      pad.clearPad();
      setOpenMenu('none');
      routeMoveStart(modelUi, move);
    },
  };
}

function buildBooleanRailAction(
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  move: MoveSession,
  split: SplitSession,
  setOpenMenu: (value: OpenMenuKind) => void,
) {
  return {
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

function resolveModelHint(
  moveHint: string | null | undefined,
  extrudeOpen: boolean,
  assembledHint: string,
  facePlaneError: string | null | undefined,
): string {
  const baseHint = moveHint ?? (extrudeOpen ? '' : assembledHint);
  return baseHint !== '' ? baseHint : (facePlaneError ?? '');
}

function buildModelViewChrome(...nodes: ReactNode[]): ReactElement {
  return createElement(Fragment, null, ...nodes);
}

function buildMoveUiProp(
  modelUi: ModelWorkspace,
  move: MoveSession,
  editingMovePad: boolean,
  pad: ReturnType<typeof useNumberPadControls>,
  setOpenMenu: (value: OpenMenuKind) => void,
  split: SplitSession,
) {
  return {
    open: modelUi.moveGizmo.open || move.open,
    canMove: true,
    hint: move.open
      ? (move.hint ?? undefined)
      : gizmoHint(
          move.selectionName,
          editingMovePad
            ? 'type a distance · Tab next · Enter OK · Esc cancel'
            : modelUi.moveGizmo.moveHint,
        ),
    onMove: () => {
      pad.clearPad();
      modelUi.booleanSession.cancelBoolean();
      split.cancelSplit();
      modelUi.hole.cancelDraft();
      modelUi.fillet.cancelDraft();
      modelUi.cancelRevolve();
      setOpenMenu('none');
      routeMoveStart(modelUi, move);
    },
  };
}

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

function buildPartTapActions(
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

type AssembledModelScreenProps = Omit<
  SketchScreenProps,
  'canvasRef' | 'updatePrompt' | 'recoveryPrompt' | 'storageFullBanner' | 'extraChildren'
> & { readonly viewChrome: ReactNode };

export function hasModelDialogOpen(modelUi: ModelWorkspace, split: SplitSession): boolean {
  return (
    modelUi.extrudeOpen ||
    modelUi.revolveOpen ||
    modelUi.booleanSession.open ||
    modelUi.moveGizmo.open ||
    split.open ||
    modelUi.holeOpen ||
    modelUi.fillet.draft !== null
  );
}

function buildChromeAndPadFlags(
  baseViewChrome: ReactNode,
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  baseHasNextField: boolean,
  showToggleButton: boolean,
  move: MoveSession,
  split: SplitSession,
  outliner: OutlinerWorkspace,
  files: ProjectFilesWorkspace,
  faceChrome: ReactNode,
  machineChrome: ReactNode,
) {
  const {
    extrudeChrome,
    revolveChrome,
    moveChrome,
    filletChrome,
    editingExtrudePad,
    editingRevolvePad,
    editingMovePad,
    editingFilletPad,
  } = buildExtrudeAndMoveChrome(modelUi, pad, showToggleButton);
  const { editingHolePad, holeChrome, holeHint } = buildHoleChromeAndHint(
    modelUi,
    pad,
    showToggleButton,
  );
  const filletDraft = modelUi.fillet.draft;
  return {
    holeHint,
    editingMovePad,
    hasNextField:
      baseHasNextField ||
      (editingExtrudePad && modelUi.openSketch) ||
      (editingRevolvePad && revolveHasSecondField(modelUi.revolveDraft)) ||
      editingMovePad ||
      editingHolePad ||
      (editingFilletPad && chamferHasSecondField(filletDraft)),
    viewChrome: buildModelViewChrome(
      baseViewChrome,
      modelUi.selectionBar,
      faceChrome,
      extrudeChrome,
      revolveChrome,
      modelUi.booleanSession.renderPanel(),
      holeChrome,
      filletChrome,
      moveChrome,
      move.renderPanel(pad, showToggleButton),
      split.renderPanel(pad, showToggleButton),
      outliner.panel,
      files.chrome,
      machineChrome,
    ),
  };
}

type SelectOtherLayer = {
  readonly ghost: GhostPickBinding | undefined;
  readonly overlay: ReactNode;
  readonly isTouch: () => boolean;
};

function buildInteractionLayer(
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  move: MoveSession,
  split: SplitSession,
  setOpenMenu: (value: OpenMenuKind) => void,
  suppressed: boolean,
  selectOther: SelectOtherLayer | undefined,
): ReactNode {
  return createElement(
    Fragment,
    null,
    modelUi.renderSelectLayer({
      allowBodyDoubleClick: !hasModelDialogOpen(modelUi, split) && !move.open,
      onEditFeature: createFeatureEditor(modelUi, pad, split, setOpenMenu),
      suppressed,
      pick: selectOther?.ghost,
      isTouch: selectOther?.isTouch,
    }),
    selectOther?.overlay,
  );
}

/** Merges Extrude, Revolve, Move, timeline, kernel status, Outliner, and file-menu props onto SketchScreen props. */
export function composeModelScreenProps(
  assembled: AssembledModelScreenProps,
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  setOpenMenu: (value: OpenMenuKind) => void,
  outliner: OutlinerWorkspace,
  files: ProjectFilesWorkspace,
  move: MoveSession,
  split: SplitSession,
  faceChrome?: ReactNode,
  facePlaneError?: string | null,
  machineExport?: MachineExportSession,
  selectOther?: SelectOtherLayer,
): AssembledModelScreenProps {
  const showToggle = assembled.numberPad.showToggleButton;
  const { holeHint, editingMovePad, hasNextField, viewChrome } = buildChromeAndPadFlags(
    assembled.viewChrome,
    modelUi,
    pad,
    assembled.numberPad.hasNextField,
    showToggle,
    move,
    split,
    outliner,
    files,
    faceChrome,
    machineExport?.chrome ?? null,
  );
  const filletDraft = modelUi.fillet.draft;
  return {
    ...assembled,
    kernelStatus: modelUi.kernelStatus,
    kernelError: modelUi.kernelError,
    onRetryKernel: modelUi.onRetryKernel,
    hint:
      holeHint ??
      split.hint ??
      resolveModelHint(
        move.hint,
        hasModelDialogOpen(modelUi, split),
        assembled.hint,
        facePlaneError,
      ),
    extrudeOpen: modelUi.extrudeOpen,
    extrudeToolActive: modelUi.extrudeToolActive,
    extrudeProfileHint: modelUi.extrudeProfileHint,
    revolveProfileHint: modelUi.revolveProfileHint,
    revolveOpen: modelUi.revolveOpen,
    booleanHint: modelUi.booleanSession.statusHint,
    booleanAction: buildBooleanRailAction(modelUi, pad, move, split, setOpenMenu),
    splitOpen: split.open,
    canSplit: split.canSplit,
    filletMode: filletDraft?.mode ?? null,
    filletHint: computeFilletPillHint(filletDraft),
    canFillet: modelUi.canFillet,
    moveUi: buildMoveUiProp(modelUi, move, editingMovePad, pad, setOpenMenu, split),
    canExtrude: assembled.canExtrude || modelUi.hasExtrudeProfile,
    canRevolve: modelUi.hasRevolveProfile,
    canvasInteractionLayer: buildInteractionLayer(
      modelUi,
      pad,
      move,
      split,
      setOpenMenu,
      assembled.openMenu === 'canvas-context',
      selectOther,
    ),
    numberPad: { ...assembled.numberPad, hasNextField },
    ...buildPartTapActions(modelUi, pad, move, split, setOpenMenu),
    viewChrome,
    onToggleOutliner: outliner.toggle,
    outlinerOpen: outliner.open,
    fileMenu: fileMenuWithSearch(files, setOpenMenu, machineExport?.openExportMachine),
  };
}
