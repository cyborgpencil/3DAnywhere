import { createElement, Fragment, type ReactElement, type ReactNode } from 'react';
import { parseNumberPadValue, type OpenMenuKind, type SketchScreenProps } from '@3da/ui';
import { BOOLEAN_FEATURE_MANIFEST } from '../../../features/boolean/src/manifest';
import type { ProjectFilesWorkspace } from '../files/useProjectFiles';
import type { MoveSession } from '../move/useMoveSession';
import type { OutlinerWorkspace } from '../outliner/useOutliner';
import type { SplitSession } from '../split/useSplitSession';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge, useNumberPadControls } from '../useSketchNumberPad';
import {
  createExtrudeNumberPadBridge,
  EXTRUDE_DISTANCE_KEY,
  EXTRUDE_THICKNESS_KEY,
} from './extrudeNumberPad';
import { createHoleNumberPadBridge } from '../hole/holeNumberPad';
import { buildHoleChromeAndHint, buildHoleTapActions } from '../hole/holeScreenHelpers';
import { createMoveNumberPadBridge, isMoveFieldKey, isMovePadInvalid } from './moveNumberPad';
import type { ModelWorkspace } from './useModelWorkspace';

function fileMenuWithSearch(
  files: ProjectFilesWorkspace,
  setOpenMenu: (value: OpenMenuKind) => void,
): ProjectFilesWorkspace['fileMenu'] {
  return {
    ...files.fileMenu,
    onCommandSearch: () => {
      setOpenMenu('command-search');
    },
  };
}

/** Builds Extrude and Move custom NumberPad bridges for the active model workspace. */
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
  ];
}

function buildExtrudeAndMoveChrome(
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  showToggleButton: boolean,
): {
  readonly extrudeChrome: ReactElement;
  readonly moveChrome: ReactElement;
  readonly editingExtrudePad: boolean;
  readonly editingMovePad: boolean;
} {
  const padState = pad.padState;
  const editingExtrudePad =
    padState !== null &&
    (padState.fieldKey === EXTRUDE_DISTANCE_KEY || padState.fieldKey === EXTRUDE_THICKNESS_KEY);
  const editingMovePad = padState !== null && isMoveFieldKey(padState.fieldKey);
  const padInvalid =
    editingExtrudePad && parseNumberPadValue(padState.buffer, padState.min, padState.max) === null;
  const shared = {
    editingFieldKey: padState?.fieldKey ?? null,
    editingBuffer: padState?.buffer ?? '',
    showKeypadButton: showToggleButton,
    padVisible: pad.padVisible,
    onTogglePad: pad.togglePadVisible,
    onPadKey: pad.handlePadKey,
    onPadNext: pad.handlePadNext,
    onPadDone: pad.handlePadDone,
  };
  return {
    editingExtrudePad,
    editingMovePad,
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
      setOpenMenu('none');
      modelUi.booleanSession.openBoolean();
    },
  };
}

function resolveModelHint(
  moveHint: string | null | undefined,
  extrudeOpen: boolean,
  moveGizmoOpen: boolean,
  assembledHint: string,
  facePlaneError: string | null | undefined,
): string {
  const baseHint = moveHint ?? (extrudeOpen || moveGizmoOpen ? '' : assembledHint);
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
      setOpenMenu('none');
      routeMoveStart(modelUi, move);
    },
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
      onEdit: (featureId: string) => {
        pad.clearPad();
        split.cancelSplit();
        setOpenMenu('none');
        modelUi.timeline.onEdit(featureId);
      },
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
      setOpenMenu('none');
      split.openSplit();
    },
    ...buildHoleTapActions(modelUi, pad, move, split, setOpenMenu),
  };
}

/** Merges Extrude, Move, timeline, kernel status, Outliner, and file-menu props onto SketchScreen props. */
export function composeModelScreenProps(
  assembled: Omit<
    SketchScreenProps,
    'canvasRef' | 'updatePrompt' | 'recoveryPrompt' | 'storageFullBanner' | 'extraChildren'
  > & {
    readonly viewChrome: ReactNode;
  },
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  setOpenMenu: (value: OpenMenuKind) => void,
  outliner: OutlinerWorkspace,
  files: ProjectFilesWorkspace,
  move: MoveSession,
  split: SplitSession,
  faceChrome?: ReactNode,
  facePlaneError?: string | null,
): typeof assembled {
  const { extrudeChrome, moveChrome, editingExtrudePad, editingMovePad } =
    buildExtrudeAndMoveChrome(modelUi, pad, assembled.numberPad.showToggleButton);
  const { editingHolePad, holeChrome, holeHint } = buildHoleChromeAndHint(
    modelUi,
    pad,
    assembled.numberPad.showToggleButton,
  );
  const movePanel = move.renderPanel(pad, assembled.numberPad.showToggleButton);
  const splitPanel = split.renderPanel(pad, assembled.numberPad.showToggleButton);
  const hasActiveModelDialog =
    modelUi.extrudeOpen ||
    modelUi.booleanSession.open ||
    modelUi.moveGizmo.open ||
    split.open ||
    modelUi.holeOpen;

  return {
    ...assembled,
    kernelStatus: modelUi.kernelStatus,
    kernelError: modelUi.kernelError,
    onRetryKernel: modelUi.onRetryKernel,
    hint:
      holeHint ??
      split.hint ??
      resolveModelHint(move.hint, hasActiveModelDialog, false, assembled.hint, facePlaneError),
    extrudeOpen: modelUi.extrudeOpen,
    extrudeToolActive: modelUi.extrudeToolActive,
    booleanHint: modelUi.booleanSession.statusHint,
    booleanAction: buildBooleanRailAction(modelUi, pad, move, split, setOpenMenu),
    splitOpen: split.open,
    canSplit: split.canSplit,
    moveUi: buildMoveUiProp(modelUi, move, editingMovePad, pad, setOpenMenu, split),
    canExtrude: assembled.canExtrude || modelUi.hasExtrudeProfile,
    canvasInteractionLayer: modelUi.renderSelectLayer(),
    numberPad: {
      ...assembled.numberPad,
      hasNextField:
        assembled.numberPad.hasNextField ||
        (editingExtrudePad && modelUi.openSketch) ||
        editingMovePad ||
        editingHolePad,
    },
    ...buildPartTapActions(modelUi, pad, move, split, setOpenMenu),
    viewChrome: buildModelViewChrome(
      assembled.viewChrome,
      modelUi.selectionBar,
      faceChrome,
      extrudeChrome,
      modelUi.booleanSession.renderPanel(),
      holeChrome,
      moveChrome,
      movePanel,
      splitPanel,
      outliner.panel,
      files.chrome,
    ),
    onToggleOutliner: outliner.toggle,
    outlinerOpen: outliner.open,
    fileMenu: fileMenuWithSearch(files, setOpenMenu),
  };
}
