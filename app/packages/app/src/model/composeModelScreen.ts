import { createElement, Fragment, type ReactElement, type ReactNode } from 'react';
import { parseNumberPadValue, type OpenMenuKind, type SketchScreenProps } from '@3da/ui';
import type { ProjectFilesWorkspace } from '../files/useProjectFiles';
import type { OutlinerWorkspace } from '../outliner/useOutliner';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge, useNumberPadControls } from '../useSketchNumberPad';
import {
  createExtrudeNumberPadBridge,
  EXTRUDE_DISTANCE_KEY,
  EXTRUDE_THICKNESS_KEY,
} from './extrudeNumberPad';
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

/** Builds Move keyboard/shortcut action hooks for useRuntimeActionHooks. */
export function buildMoveActionBindings(
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  setOpenMenu: (value: OpenMenuKind) => void,
) {
  return {
    moveOpen: modelUi.moveGizmo.open,
    canApplyMove: !isMovePadInvalid(pad.padState),
    applyMove: () => {
      pad.flushPad();
      modelUi.moveGizmo.applyMove();
    },
    cancelMove: () => {
      pad.clearPad();
      modelUi.moveGizmo.cancelMove();
    },
    onMoveTap: () => {
      pad.clearPad();
      setOpenMenu('none');
      modelUi.moveGizmo.toggleMove();
    },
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
): typeof assembled {
  const { extrudeChrome, moveChrome, editingExtrudePad, editingMovePad } =
    buildExtrudeAndMoveChrome(modelUi, pad, assembled.numberPad.showToggleButton);

  return {
    ...assembled,
    kernelStatus: modelUi.kernelStatus,
    kernelError: modelUi.kernelError,
    hint: modelUi.extrudeOpen || modelUi.moveGizmo.open ? '' : assembled.hint,
    extrudeOpen: modelUi.extrudeOpen,
    moveUi: {
      open: modelUi.moveGizmo.open,
      canMove: modelUi.moveGizmo.canMove,
      hint: editingMovePad
        ? 'type a distance · Tab next · Enter OK · Esc cancel'
        : modelUi.moveGizmo.moveHint,
      onMove: () => {
        pad.clearPad();
        setOpenMenu('none');
        modelUi.moveGizmo.toggleMove();
      },
    },
    canExtrude: assembled.canExtrude || modelUi.hasExtrudeProfile,
    canvasInteractionLayer: modelUi.renderSelectLayer(),
    numberPad: {
      ...assembled.numberPad,
      hasNextField:
        assembled.numberPad.hasNextField ||
        (editingExtrudePad && modelUi.openSketch) ||
        editingMovePad,
    },
    timeline: {
      ...modelUi.timeline,
      onEdit: (featureId) => {
        pad.clearPad();
        setOpenMenu('none');
        modelUi.timeline.onEdit(featureId);
      },
    },
    viewChrome: createElement(
      Fragment,
      null,
      assembled.viewChrome,
      extrudeChrome,
      moveChrome,
      outliner.panel,
      files.chrome,
    ),
    onToggleOutliner: outliner.toggle,
    outlinerOpen: outliner.open,
    fileMenu: fileMenuWithSearch(files, setOpenMenu),
    onExtrudeTap: () => {
      pad.clearPad();
      setOpenMenu('none');
      modelUi.onExtrudeTap();
    },
  };
}
