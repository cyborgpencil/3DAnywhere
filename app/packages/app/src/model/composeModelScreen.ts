import { createElement, Fragment, type ReactElement, type ReactNode } from 'react';
import { isZeroVec3Deg } from '@3da/core';
import { parseNumberPadValue, type OpenMenuKind, type SketchScreenProps } from '@3da/ui';
import {
  buildModelPadShared,
  fileMenuWithSearch,
  type PartEmptyAndSettingsOptions,
} from './composeModelEmptyHelper';
import type { ProjectFilesWorkspace } from '../files/useProjectFiles';
import type { MachineExportSession } from '../machine/useMachineExport';
import type { MoveSession } from '../move/useMoveSession';
import { routeMoveStart } from '../move/moveWiring';
import type { OutlinerWorkspace } from '../outliner/useOutliner';
import { PATTERN_COUNT_KEY, PATTERN_DISTANCE_KEY } from '../pattern/patternNumberPad';
import type { PatternSession } from '../pattern/usePatternSession';
import type { SolidToolsSession } from '../solid-tools/useSolidToolsSession';
import { isSplitPadFieldKey } from '../split/splitNumberPad';
import type { SplitSession } from '../split/useSplitSession';
import type { useNumberPadControls } from '../useSketchNumberPad';
import { isFilletFieldKey } from '../fillet/filletNumberPad';
import {
  buildFilletChrome,
  chamferHasSecondField,
  computeFilletPillHint,
} from '../fillet/filletScreenHelpers';
import { EXTRUDE_DISTANCE_KEY, EXTRUDE_THICKNESS_KEY } from './extrudeNumberPad';
import { buildBridgeChromeAndHint, renderSketchMoveGizmo } from '../bridge/bridgeChromeHelpers';
import { buildHoleChromeAndHint } from '../hole/holeScreenHelpers';
import { isMoveFieldKey, isMovePadInvalid } from './moveNumberPad';
import {
  buildRevolveChrome,
  isEditingRevolvePad,
  revolveHasSecondField,
} from '../revolve/revolveScreenHelpers';
import { buildModelPartActions } from './modelPartActions';
import type { GhostPickBinding } from './ghostPick';
import type { ModelWorkspace } from './useModelWorkspace';

export {
  buildModelNumberPadBridges,
  type PartEmptyAndSettingsOptions,
} from './composeModelEmptyHelper';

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

export { routeMoveStart };

/** Builds Move keyboard/shortcut action hooks for useRuntimeActionHooks (gizmo or Move card). */
export function buildMoveActionBindings(
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  setOpenMenu: (value: OpenMenuKind) => void,
  move: MoveSession,
) {
  const gizmoOpen = modelUi.moveGizmo.open;
  const d = modelUi.moveGizmo.deltaMm;
  const r = modelUi.moveGizmo.rotationDeg;
  return {
    moveOpen: gizmoOpen || move.open,
    canApplyMove:
      !isMovePadInvalid(pad.padState) &&
      (gizmoOpen ? Math.hypot(d.x, d.y, d.z) > 1e-6 || !isZeroVec3Deg(r) : move.canApply),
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
  pattern?: PatternSession,
) {
  return {
    open: modelUi.moveGizmo.open || move.open,
    canMove: true,
    hint: move.open
      ? (move.hint ?? undefined)
      : modelUi.moveGizmo.editingFeatureName && !editingMovePad
        ? `Editing ${modelUi.moveGizmo.editingFeatureName} · delta & rotation unlocked`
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
      pattern?.cancelPattern();
      modelUi.hole.cancelDraft();
      modelUi.bridge.cancelDraft();
      modelUi.fillet.cancelDraft();
      modelUi.cancelRevolve();
      setOpenMenu('none');
      routeMoveStart(modelUi, move);
    },
  };
}

type AssembledModelScreenProps = Omit<
  SketchScreenProps,
  'canvasRef' | 'updatePrompt' | 'recoveryPrompt' | 'storageFullBanner' | 'extraChildren'
> & { readonly viewChrome: ReactNode };

export function hasModelDialogOpen(
  modelUi: ModelWorkspace,
  split: SplitSession,
  pattern?: PatternSession,
  solidToolsOpen?: boolean,
): boolean {
  return (
    modelUi.extrudeOpen ||
    modelUi.revolveOpen ||
    modelUi.booleanSession.open ||
    modelUi.moveGizmo.open ||
    split.open ||
    Boolean(pattern?.open) ||
    Boolean(solidToolsOpen) ||
    modelUi.holeOpen ||
    modelUi.bridge.open ||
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
  pattern?: PatternSession,
  constructChrome?: ReactNode,
  solidToolsChrome?: ReactNode,
  camActive?: boolean,
  meshActive?: boolean,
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
  const { editingBridgePad, bridgeChrome, bridgeHint } = buildBridgeChromeAndHint(
    modelUi.bridge,
    pad,
    showToggleButton,
  );
  const filletDraft = modelUi.fillet.draft;
  const editingPatternPad =
    pad.padState?.fieldKey === PATTERN_COUNT_KEY || pad.padState?.fieldKey === PATTERN_DISTANCE_KEY;
  return {
    holeHint,
    bridgeHint,
    editingMovePad,
    hasNextField:
      baseHasNextField ||
      (editingExtrudePad && modelUi.openSketch) ||
      (editingRevolvePad && revolveHasSecondField(modelUi.revolveDraft)) ||
      editingMovePad ||
      editingHolePad ||
      editingBridgePad ||
      editingPatternPad ||
      (pad.padState !== null && isSplitPadFieldKey(pad.padState.fieldKey)) ||
      (editingFilletPad && chamferHasSecondField(filletDraft)),
    viewChrome: buildModelViewChrome(
      baseViewChrome,
      camActive || meshActive ? null : modelUi.selectionBar,
      faceChrome,
      extrudeChrome,
      revolveChrome,
      modelUi.booleanSession.renderPanel(),
      holeChrome,
      bridgeChrome,
      filletChrome,
      moveChrome,
      move.renderPanel(pad, showToggleButton),
      split.renderPanel(pad, showKeypadButtonOrToggle(showToggleButton)),
      pattern?.renderPanel(pad, showToggleButton) ?? null,
      outliner.panel,
      files.chrome,
      machineChrome,
      constructChrome ?? null,
      solidToolsChrome ?? null,
    ),
  };
}

function showKeypadButtonOrToggle(v: boolean): boolean {
  return v;
}

type SelectOtherLayer = {
  readonly ghost: GhostPickBinding | undefined;
  readonly overlay: ReactNode;
  readonly isTouch: () => boolean;
};

function buildInteractionLayer(
  modelUi: ModelWorkspace,
  editFeature: (featureId: string) => void,
  move: MoveSession,
  split: SplitSession,
  pattern: PatternSession | undefined,
  suppressed: boolean,
  selectOther: SelectOtherLayer | undefined,
  extra?: PartEmptyAndSettingsOptions,
  assembled?: AssembledModelScreenProps,
): ReactNode {
  if (extra?.meshActive) return null;
  const splitPick =
    split.open && (split.toolKind === 'face' || split.toolKind === 'body')
      ? { mode: split.toolKind, onPickHit: split.onPickHit }
      : undefined;
  const edgePick = pattern?.open ? { onPickHit: pattern.onPickEdgeHit } : undefined;
  return createElement(
    Fragment,
    null,
    modelUi.renderSelectLayer({
      allowBodyDoubleClick:
        !hasModelDialogOpen(modelUi, split, pattern, extra?.solidToolsOpen) && !move.open,
      onEditFeature: editFeature,
      suppressed,
      selectToolKind: assembled?.selectToolKind,
      selectModifierOp: assembled?.selectModifierOp,
      paintRadiusPx: extra?.paintRadiusPx,
      pick: selectOther?.ghost,
      isTouch: selectOther?.isTouch,
      splitPick,
      edgePick,
      newSketchPick: extra?.newSketchPick,
    }),
    renderSketchMoveGizmo(move, assembled),
    split.renderGizmoOverlay(selectOther?.isTouch()),
    selectOther?.overlay,
  );
}

function modelToolStateFields(
  modelUi: ModelWorkspace,
  split: SplitSession,
  pattern: PatternSession | undefined,
  canSketchExtrude: boolean,
) {
  const filletDraft = modelUi.fillet.draft;
  return {
    extrudeOpen: modelUi.extrudeOpen,
    extrudeToolActive: modelUi.extrudeToolActive,
    extrudeProfileHint: modelUi.extrudeProfileHint,
    revolveProfileHint: modelUi.revolveProfileHint,
    revolveOpen: modelUi.revolveOpen,
    booleanHint: modelUi.booleanSession.statusHint,
    splitOpen: split.open,
    canSplit: split.canSplit,
    patternOpen: Boolean(pattern?.open),
    canPattern: Boolean(pattern?.canPattern),
    filletMode: filletDraft?.mode ?? null,
    filletHint: computeFilletPillHint(filletDraft),
    canFillet: modelUi.canFillet,
    canExtrude: canSketchExtrude || modelUi.hasExtrudeProfile,
    canRevolve: modelUi.hasRevolveProfile,
  };
}

function resolveModelChromeAndHint(
  assembled: AssembledModelScreenProps,
  modelUi: ModelWorkspace,
  move: MoveSession,
  split: SplitSession,
  pattern: PatternSession | undefined,
  chrome: ReturnType<typeof buildChromeAndPadFlags>,
  facePlaneError: string | null | undefined,
  extra: PartEmptyAndSettingsOptions | undefined,
): { readonly hint: string; readonly viewChrome: ReactNode } {
  const hint =
    chrome.holeHint ??
    chrome.bridgeHint ??
    split.hint ??
    pattern?.hint ??
    resolveModelHint(
      move.hint,
      hasModelDialogOpen(modelUi, split, pattern, extra?.solidToolsOpen),
      assembled.hint,
      facePlaneError,
    );
  // The old "No bodies yet" popup is gone (2026-12-08, owner): an empty Part view shows no card.
  return { hint, viewChrome: chrome.viewChrome };
}

function mergeComposedModelProps(
  assembled: AssembledModelScreenProps,
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  setOpenMenu: (value: OpenMenuKind) => void,
  outliner: OutlinerWorkspace,
  files: ProjectFilesWorkspace,
  move: MoveSession,
  split: SplitSession,
  facePlaneError: string | null | undefined,
  machineExport: MachineExportSession | undefined,
  selectOther: SelectOtherLayer | undefined,
  pattern: PatternSession | undefined,
  extra: PartEmptyAndSettingsOptions | undefined,
  chrome: ReturnType<typeof buildChromeAndPadFlags>,
  builtActions: ReturnType<typeof buildModelPartActions>,
) {
  const { hint, viewChrome } = resolveModelChromeAndHint(
    assembled,
    modelUi,
    move,
    split,
    pattern,
    chrome,
    facePlaneError,
    extra,
  );
  return {
    ...assembled,
    ...modelToolStateFields(modelUi, split, pattern, assembled.canExtrude),
    toolPanelOpen: Boolean(assembled.toolPanelOpen) || Boolean(extra?.solidToolsOpen),
    kernelStatus: modelUi.kernelStatus,
    kernelError: modelUi.kernelError,
    onRetryKernel: modelUi.onRetryKernel,
    hint,
    partActions: builtActions.partActions,
    partMoreItems: extra?.partMoreItems,
    booleanAction: builtActions.booleanAction,
    moveUi: buildMoveUiProp(modelUi, move, chrome.editingMovePad, pad, setOpenMenu, split, pattern),
    canvasInteractionLayer: buildInteractionLayer(
      modelUi,
      builtActions.editFeature,
      move,
      split,
      pattern,
      assembled.openMenu === 'canvas-context',
      selectOther,
      extra,
      assembled,
    ),
    numberPad: { ...assembled.numberPad, hasNextField: chrome.hasNextField },
    ...builtActions.tap,
    viewChrome,
    onToggleOutliner: outliner.toggle,
    outlinerOpen: outliner.open,
    fileMenu: fileMenuWithSearch(files, setOpenMenu, machineExport?.openExportMachine, extra),
  };
}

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
  pattern?: PatternSession,
  extra?: PartEmptyAndSettingsOptions,
  solidTools?: SolidToolsSession,
): AssembledModelScreenProps {
  const chrome = buildChromeAndPadFlags(
    assembled.viewChrome,
    modelUi,
    pad,
    assembled.numberPad.hasNextField,
    assembled.numberPad.showToggleButton,
    move,
    split,
    outliner,
    files,
    faceChrome,
    machineExport?.chrome ?? null,
    pattern,
    extra?.constructChrome,
    extra?.solidToolsChrome,
    extra?.camActive,
    extra?.meshActive,
  );
  const builtActions = buildModelPartActions(
    assembled.canExtrude,
    modelUi,
    pad,
    move,
    split,
    setOpenMenu,
    pattern,
    solidTools,
  );
  return mergeComposedModelProps(
    assembled,
    modelUi,
    pad,
    setOpenMenu,
    outliner,
    files,
    move,
    split,
    facePlaneError,
    machineExport,
    selectOther,
    pattern,
    extra,
    chrome,
    builtActions,
  );
}
