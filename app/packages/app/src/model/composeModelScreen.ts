import { createElement, Fragment, type ReactNode } from 'react';
import {
  parseNumberPadValue,
  type NumberPadState,
  type OpenMenuKind,
  type SketchScreenProps,
} from '@3da/ui';
import type { ProjectFilesWorkspace } from '../files/useProjectFiles';
import { isMoveAxisKey } from '../move/useMoveDraft';
import type { MoveSession } from '../move/useMoveSession';
import type { OutlinerWorkspace } from '../outliner/useOutliner';
import { EXTRUDE_DISTANCE_KEY, EXTRUDE_THICKNESS_KEY } from './extrudeNumberPad';
import type { ModelWorkspace } from './useModelWorkspace';
import type { useNumberPadControls } from '../useSketchNumberPad';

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

function extrudePadStatus(padState: NumberPadState | null) {
  const editingExtrudePad =
    padState !== null &&
    (padState.fieldKey === EXTRUDE_DISTANCE_KEY || padState.fieldKey === EXTRUDE_THICKNESS_KEY);
  const padInvalid =
    editingExtrudePad && parseNumberPadValue(padState.buffer, padState.min, padState.max) === null;
  return { editingExtrudePad, padInvalid };
}

function renderExtrudeChrome(
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  padInvalid: boolean,
  showKeypadButton: boolean | undefined,
): ReactNode {
  const padState = pad.padState;
  return modelUi.renderChrome({
    editingFieldKey: padState?.fieldKey ?? null,
    editingBuffer: padState?.buffer ?? '',
    padInvalid,
    showKeypadButton,
    padVisible: pad.padVisible,
    onTogglePad: pad.togglePadVisible,
    onOpenField: (key) => {
      pad.openField(key);
    },
    onPadKey: pad.handlePadKey,
    onPadNext: pad.handlePadNext,
    onPadDone: pad.handlePadDone,
    onApplyWithPad: () => {
      pad.flushPad();
      modelUi.applyExtrude();
    },
    onCancelWithPad: () => {
      pad.clearPad();
      modelUi.cancelExtrude();
    },
  });
}

/** Merges Extrude, timeline, kernel status, Outliner, and file-menu props onto SketchScreen props. */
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
): typeof assembled {
  const padState = pad.padState;
  const { editingExtrudePad, padInvalid } = extrudePadStatus(padState);
  const extrudeChrome = renderExtrudeChrome(
    modelUi,
    pad,
    padInvalid,
    assembled.numberPad.showToggleButton,
  );
  const movePanel = move.renderPanel(pad, assembled.numberPad.showToggleButton);

  return {
    ...assembled,
    kernelStatus: modelUi.kernelStatus,
    kernelError: modelUi.kernelError,
    hint: move.hint ?? (modelUi.extrudeOpen ? '' : assembled.hint),
    extrudeOpen: modelUi.extrudeOpen,
    canExtrude: assembled.canExtrude || modelUi.hasExtrudeProfile,
    canvasInteractionLayer: modelUi.renderSelectLayer(),
    numberPad: {
      ...assembled.numberPad,
      hasNextField:
        assembled.numberPad.hasNextField ||
        (editingExtrudePad && modelUi.openSketch) ||
        (padState !== null && isMoveAxisKey(padState.fieldKey)),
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
      movePanel,
      outliner.panel,
      files.chrome,
    ),
    onToggleOutliner: outliner.toggle,
    outlinerOpen: outliner.open,
    fileMenu: fileMenuWithSearch(files, setOpenMenu),
    onExtrudeTap: () => {
      pad.clearPad();
      move.cancel();
      setOpenMenu('none');
      modelUi.onExtrudeTap();
    },
  };
}
