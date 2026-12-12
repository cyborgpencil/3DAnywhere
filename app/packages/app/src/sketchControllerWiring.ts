import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { NodeId, Tool } from '@3da/core';
import { useBackNavigation, type OpenMenuKind, type RenderGhostFlatBody } from '@3da/ui';
import { DIMENSION_TOOL_ID } from '../../features/dimensions/src/index';
import { COMMAND_CATALOG } from './commandCatalog';
import type { useDeviceUiSettings } from './deviceUiSettings';
import { routeMoveStart } from './model/composeModelScreen';
import type { ModelWorkspace } from './model/useModelWorkspace';
import type { MoveSession } from './move/useMoveSession';
import { useGhostFlatBodies } from './modeView/useModeView';
import type { AppRuntime } from './runtime';
import type { useSketchOnFace } from './sketch-on-face/useSketchOnFace';
import {
  buildBlockedMovePromptProps,
  buildRailAndMenuCallbacks,
  createBackActionExecutor,
  type useRuntimeSubscriptions,
  type useUiOverlayState,
} from './sketchControllerHelpers';
import { buildModelNumberPadBridges } from './model/composeModelScreen';
import { useSketchToolHandlers } from './sketchToolHandlers';
import { useMoveChromeSync } from './move/moveWiring';
import type { SplitSession } from './split/useSplitSession';
import type { PatternSession } from './pattern/usePatternSession';
import type { ArtworkSessions } from './machine/artworkSessions';
import type { ProjectImageSessions } from './images/useProjectImageSessions';
import { buildSketchViewportModel } from './sketchViewModel';
import type { MoveEntityPreview } from './sketchOverlayBuilders';
import { buildSketchImageRenderables } from './images/imageProjection';
import { getPreviewImageOverride, subscribeImagePreview } from './images/imageRegistry';
import { getActivePlaneFrame } from './sketchProjection';
import { useNumberPadControls, type CustomNumberPadBridge } from './useSketchNumberPad';
import type { useSketchAuxTools } from './sketchAux';
import type { useStep2Controller } from './useStep2Controller';
import type { SketchToolHandlers } from './sketchControllerHelpers';
import type { PartMeasureSession } from './measure/useMeasureElements';
export { useRailChromeFor } from './useRailChromeFor';

/** Closes the 3D gizmo or the Move card, whichever is open (true when one was open). */
export function cancelAnyMove(modelUi: ModelWorkspace, move: MoveSession): boolean {
  const gizmoOpen = modelUi.moveGizmo.open;
  if (gizmoOpen) modelUi.moveGizmo.cancelMove();
  return move.cancel() || gizmoOpen;
}

export function dialogScopeKeyFor(
  modelUi: ModelWorkspace,
  splitOpen: boolean,
  moveOpen: boolean,
  editingDimId: NodeId | undefined,
  openMenu: OpenMenuKind,
  activeToolId: string | null,
  artworkScopeKey: string | null = null,
  imageScopeKey: string | null = null,
  patternOpen = false,
): string {
  if (modelUi.extrudeOpen) return 'extrude';
  if (modelUi.revolveOpen) return 'revolve';
  if (splitOpen) return 'split';
  if (patternOpen) return 'pattern';
  if (modelUi.holeOpen) return 'hole';
  if (modelUi.fillet.draft) return `fillet:${modelUi.fillet.draft.mode}`;
  if (modelUi.moveGizmo.open || moveOpen) return 'move';
  if (artworkScopeKey) return artworkScopeKey;
  if (imageScopeKey) return imageScopeKey;
  if (editingDimId) return `dim:${editingDimId}`;
  if (openMenu === 'snap') return 'snap';
  return activeToolId ?? 'none';
}

export function moveEntityPreviewFor(
  activeSketchId: NodeId | null,
  move: MoveSession,
): MoveEntityPreview | null {
  return move.open && activeSketchId !== null
    ? {
        sketchId: activeSketchId,
        positions: move.preview?.entities?.positions,
        blockerIds: move.previewBlockerIds,
      }
    : null;
}

export function viewportModelFor(
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  step2: ReturnType<typeof useStep2Controller>,
  ui: {
    readonly aux: { readonly hint: string | null };
    readonly partMeasure?: { readonly hint: string | null } | undefined;
  },
  moveIds: readonly string[],
  referenceBroken = false,
  tintByLayer = false,
  suppressIdleHover = false,
  moveEntityPreview?: Parameters<typeof buildSketchViewportModel>[0]['moveEntityPreview'],
  ghostFlat?: { readonly bodies: readonly RenderGhostFlatBody[]; readonly transform: string },
  imagePreview: Parameters<typeof buildSketchImageRenderables>[5] = null,
  showGridOverride?: boolean,
) {
  const vm = buildSketchViewportModel({
    doc: rt.doc,
    camera: rt.camera,
    viewport: rt.viewport,
    gridSizeMm: rt.snapSettings.gridSizeMm,
    showGrid: showGridOverride ?? rt.snapSettings.showGrid,
    tempSnapGridView: rt.snapTempGrid?.view ?? null,
    sketchSelection: rt.sketchSelection,
    toolSnapshot: rt.toolSnapshot,
    idleNode: rt.idleNode,
    lastInputDevice: rt.lastInputDevice,
    constraintIconsVisible: step2.effectiveConstraintIconsVisible,
    selectedConstraintId: step2.effectiveSelectedConstraintId,
    editContext: step2.editContext,
    showSketchDimensions: step2.showSketchDimensions,
    measureHint: ui.partMeasure?.hint ?? ui.aux.hint,
    moveHighlightIds: moveIds,
    moveEntityPreview,
    referenceBroken,
    tintByLayer,
    suppressIdleHover,
    images: buildSketchImageRenderables(
      rt.doc,
      getActivePlaneFrame(rt.doc),
      rt.camera,
      rt.viewport,
      rt.imageEntries,
      imagePreview,
    ),
  });
  if (!ghostFlat) return vm;
  return {
    ...vm,
    scene: {
      ...vm.scene,
      ghostFlatBodies: ghostFlat.bodies,
      ghostFlatTransform: ghostFlat.transform,
    },
  };
}

export function useViewportModelFor(
  runtime: AppRuntime,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  step2: ReturnType<typeof useStep2Controller>,
  ui: {
    readonly aux: { readonly hint: string | null };
    readonly partMeasure?: { readonly hint: string | null } | undefined;
  },
  uiMode: 'sketch' | 'part',
  modelUi: ModelWorkspace,
  moveIds: readonly string[],
  referenceBroken: boolean,
  machineOpen: boolean,
  artworkOpen: boolean,
  moveEntityPreview?: Parameters<typeof buildSketchViewportModel>[0]['moveEntityPreview'],
  showGridOverride?: boolean,
) {
  const ghostFlat = useGhostFlatBodies(
    runtime,
    rt.doc,
    rt.camera,
    rt.viewport,
    uiMode,
    modelUi.solids,
    modelUi.lastRebuild,
  );
  const imagePreview = useSyncExternalStore(subscribeImagePreview, getPreviewImageOverride);
  return viewportModelFor(
    rt,
    step2,
    ui,
    moveIds,
    referenceBroken,
    machineOpen,
    artworkOpen || machineOpen,
    moveEntityPreview,
    ghostFlat,
    imagePreview,
    showGridOverride,
  );
}

export function desktopAssembleFields(
  modelUi: ModelWorkspace,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
) {
  return {
    showToast,
    solids: modelUi.solids,
    selectedSolids: modelUi.selectedSolids,
    setSelectedSolids: modelUi.setSelectedSolids,
    extrudeOpen:
      modelUi.extrudeOpen ||
      modelUi.revolveOpen ||
      modelUi.holeOpen ||
      modelUi.fillet.draft !== null,
  };
}

export function railCallbacksFor(
  runtime: AppRuntime,
  ui: ReturnType<typeof useUiOverlayState> & {
    readonly pad: ReturnType<typeof useNumberPadControls>;
    readonly handlers: SketchToolHandlers;
    readonly aux: ReturnType<typeof useSketchAuxTools>;
    readonly partMeasure: PartMeasureSession;
  },
  step2: ReturnType<typeof useStep2Controller>,
  modelUi: ModelWorkspace,
  move: MoveSession,
  uiMode: 'sketch' | 'part',
  clearToast?: () => void,
) {
  return buildRailAndMenuCallbacks({
    runtime,
    setOpenMenu: ui.setOpenMenu,
    pad: ui.pad,
    step2,
    handlers: ui.handlers,
    solids: modelUi.solids,
    clearToast,
    onMeasure: () => {
      if (uiMode === 'part') {
        ui.aux.cancel();
        ui.partMeasure.start();
      } else {
        ui.partMeasure.cancel();
        ui.aux.startMeasure();
      }
    },
    onConstruct: ui.aux.startConstruct,
    measureActive: uiMode === 'part' ? ui.partMeasure.armed : ui.aux.measureArmed,
    measureTooltip: ui.partMeasure.tooltip,
    constructActive: ui.aux.constructArmed,
    onMove: () => {
      routeMoveStart(modelUi, move);
    },
    moveActive: move.open || modelUi.moveGizmo.open,
  });
}

export function faceRailArgs(sketchOnFace: ReturnType<typeof useSketchOnFace>) {
  return {
    selectedFace: sketchOnFace.selectedFaceOption,
    existingPlanes: sketchOnFace.existingPlanes,
    onCreateSketchOnFace: sketchOnFace.onCreateSketchOnFace,
    onCreateSketchOnViewPlane: sketchOnFace.onCreateSketchOnViewPlane,
    onHoverViewPlane: sketchOnFace.onHoverViewPlane,
    newSketchPlanePreviews: sketchOnFace.newSketchPlanePreviews,
    onChangeSketchBasePlane: sketchOnFace.onChangeSketchBasePlane,
    onChangeSketchOnFace: sketchOnFace.onChangeSketchOnFace,
    onChangeSketchPlane: sketchOnFace.onChangeSketchPlane,
  };
}

export type CommandSearchContext = {
  readonly desktop: boolean;
  readonly hasSketch: boolean;
  readonly solidCount: number;
  readonly canBridge: boolean;
  readonly canBreakLink?: boolean | undefined;
};

const SKETCH_ONLY_COMMANDS = new Set([
  'tool.line',
  'tool.rect',
  'tool.circle',
  'tool.arc',
  'tool.polygon',
  'tool.ellipse',
  'tool.spline',
  'tool.dimension',
  'sketch.construct',
  'tool.project',
  'tool.offset',
  'tool.trim',
  'tool.mirror',
  'tool.hatch',
  'tool.strokeOutline',
  'tool.combineRegions',
  'svg.export',
]);

const SINGLE_BODY_COMMANDS = new Set([
  'tool.fillet',
  'tool.chamfer',
  'tool.hole',
  'tool.split',
  'tool.shell',
  'tool.draft',
  'tool.pattern',
  'tool.circPattern',
  'tool.mirrorBody',
  'tool.pushPull',
]);

function disabledReasonFor(id: string, ctx: CommandSearchContext): string | undefined {
  if (id === 'tool.boolean' && ctx.solidCount < 2) return 'Needs 2 solid bodies';
  if (SINGLE_BODY_COMMANDS.has(id) && ctx.solidCount < 1) return 'Select a body in Part mode';
  if (id === 'tool.bridge' && !ctx.canBridge) return 'Needs 2 nodes';
  if (!ctx.hasSketch && SKETCH_ONLY_COMMANDS.has(id)) return 'Open a sketch first';
  if (id === 'tool.break-link' && ctx.canBreakLink === false) return 'Select a linked projection';
  return undefined;
}

export function commandSearchFor(
  ui: {
    readonly setOpenMenu: (menu: OpenMenuKind) => void;
    readonly aux: {
      readonly runCommand: (id: string) => void;
      readonly recentIds?: readonly string[] | undefined;
    };
  },
  desktopOrCtx: boolean | CommandSearchContext,
) {
  const ctx: CommandSearchContext =
    typeof desktopOrCtx === 'boolean'
      ? {
          desktop: desktopOrCtx,
          hasSketch: true,
          solidCount: 2,
          canBridge: true,
          canBreakLink: true,
        }
      : desktopOrCtx;
  const visible = ctx.desktop
    ? COMMAND_CATALOG
    : COMMAND_CATALOG.filter((command) => !command.id.startsWith('svg.'));
  return {
    commands: visible.map((command) => {
      const reason = disabledReasonFor(command.id, ctx);
      return reason ? { ...command, disabled: true, disabledReason: reason } : command;
    }),
    recentIds: ui.aux.recentIds,
    onRun: (id: string) => {
      ui.setOpenMenu('none');
      ui.aux.runCommand(id);
    },
    onClose: () => {
      ui.setOpenMenu('none');
    },
  };
}

export function numericKeysForTool(activeTool: Tool | null): readonly string[] {
  return (
    activeTool?.params.filter((p) => p.kind !== 'boolean' && p.kind !== 'enum').map((p) => p.key) ??
    []
  );
}

export function visibleToolLabelFor(
  activeTool: Tool | null,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
): string | null {
  return activeTool && activeTool.rail.group !== 'hidden' ? rt.toolSnapshot.activeToolLabel : null;
}

export function deviceUiFields(deviceUi: ReturnType<typeof useDeviceUiSettings>) {
  return {
    sizeScale: deviceUi.sizeScale,
    snapStrengthPx: deviceUi.snapStrengthPx,
    menuTransparency: deviceUi.menuTransparency,
    navigationPrefs: deviceUi.navigationPrefs,
    onChangeSizeScale: deviceUi.setSizeScale,
    onChangeSnapStrengthPx: deviceUi.setSnapStrengthPx,
    onChangeMenuTransparency: deviceUi.setMenuTransparency,
    onChangeNavigationPrefs: deviceUi.setNavigationPrefs,
  };
}

export function useReferenceDimensionAutoOpen(
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  pad: ReturnType<typeof useNumberPadControls>,
): void {
  const isDimActive = rt.toolSnapshot.activeToolId === DIMENSION_TOOL_ID;
  const dimType = rt.toolSnapshot.paramValues.dimType?.value;
  const refPairKey =
    isDimActive &&
    dimType !== 'reference' &&
    typeof rt.toolSnapshot.paramValues.refPairKey?.value === 'string'
      ? rt.toolSnapshot.paramValues.refPairKey.value
      : '';
  const lastPairRef = useRef('');

  useEffect(() => {
    if (isDimActive && dimType === 'reference' && pad.padState?.fieldKey === 'value') {
      pad.clearPad();
    }
    if (refPairKey && refPairKey !== lastPairRef.current) {
      lastPairRef.current = refPairKey;
      pad.openField('value');
    } else if (!refPairKey) {
      lastPairRef.current = '';
    }
  }, [dimType, isDimActive, pad, refPairKey]);
}

export function useBackNavFor(deps: {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly uiState: ReturnType<typeof useUiOverlayState>;
  readonly handlers: SketchToolHandlers;
}) {
  const { runtime, rt, pad, uiState, handlers } = deps;
  const blockedPromptOpen = Boolean(
    buildBlockedMovePromptProps(rt.doc, rt.toolSnapshot.activeToolId, rt.idleNode, runtime),
  );
  const backNav = useBackNavigation({
    getState: () => ({
      leaveAppPromptOpen: uiState.leaveAppPromptOpen,
      leaveToolPromptOpen: uiState.pendingLeave !== null,
      blockedMovePromptOpen: blockedPromptOpen,
      numberPadOpen: pad.padState !== null,
      openMenu: uiState.openMenu,
      activeToolId: rt.toolSnapshot.activeToolId,
      canLeave: rt.toolSnapshot.canLeave,
    }),
    onAction: createBackActionExecutor(
      uiState.setLeaveAppPromptOpen,
      uiState.setPendingLeave,
      runtime.idleNodeController.dismissPendingBlockedFix,
      pad.clearPad,
      uiState.setOpenMenu,
      handlers.requestLeaveOrSwitch,
    ),
  });
  return { backNav, blockedPromptOpen };
}

function useEditDimBridge(step2: ReturnType<typeof useStep2Controller>): CustomNumberPadBridge {
  return useMemo(
    () => ({
      isActive: step2.isEditingDimension,
      getSpec: step2.getEditDimFieldSpec,
      applyValue: step2.updateEditDimFieldValue,
    }),
    [step2],
  );
}

import { collectPadBridges } from './sketchSubToolWorkspaces';

export function useUiBridgesAndBackNav(deps: {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly activeTool: Tool | null;
  readonly numericFieldKeys: readonly string[];
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly modelUi: ModelWorkspace;
  readonly move: MoveSession;
  readonly split: SplitSession;
  readonly pattern?: PatternSession | undefined;
  readonly artwork: ArtworkSessions;
  readonly projectImages: ProjectImageSessions;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly clearToast?: (() => void) | undefined;
  readonly uiState: ReturnType<typeof useUiOverlayState>;
}) {
  const dimBridge = useEditDimBridge(deps.step2);
  const modelBridges = useMemo(
    () => buildModelNumberPadBridges(deps.modelUi, deps.runtime),
    [deps.modelUi, deps.runtime],
  );
  const dialogScopeKey = dialogScopeKeyFor(
    deps.modelUi,
    deps.split.open,
    deps.move.open,
    deps.step2.effectiveEditingDim?.dimId,
    deps.uiState.openMenu,
    deps.rt.toolSnapshot.activeToolId,
    deps.artwork.activeScopeKey,
    deps.projectImages.scopeKey,
    Boolean(deps.pattern?.open),
  );
  const pad = useNumberPadControls(
    deps.runtime,
    deps.numericFieldKeys,
    collectPadBridges(dimBridge, modelBridges, deps),
    dialogScopeKey,
  );
  useEffect(() => {
    deps.modelUi.bindMoveFieldOpener(pad.openField);
  }, [deps.modelUi, pad]);
  useMoveChromeSync(
    deps.move.open ||
      deps.split.open ||
      Boolean(deps.pattern?.open) ||
      deps.artwork.anyOpen ||
      deps.projectImages.anyOpen,
    deps.uiState.setOpenMenu,
    pad.clearPad,
  );
  const { clearToast } = deps;
  const openMenu = deps.uiState.openMenu;
  const editingDim = deps.step2.effectiveEditingDim;
  useEffect(() => {
    if (pad.padState !== null || openMenu !== 'none' || editingDim !== null) {
      clearToast?.();
    }
  }, [clearToast, editingDim, openMenu, pad.padState]);
  useReferenceDimensionAutoOpen(deps.rt, pad);
  const handlers = useSketchToolHandlers({
    runtime: deps.runtime,
    pad,
    step2: deps.step2,
    cancelMove: () => cancelAnyMove(deps.modelUi, deps.move),
    cancelHatch: deps.artwork.cancelAll,
    showToast: deps.showToast,
    clearToast: deps.clearToast,
    ...deps.uiState,
  });
  const { backNav, blockedPromptOpen } = useBackNavFor({
    runtime: deps.runtime,
    rt: deps.rt,
    pad,
    uiState: deps.uiState,
    handlers,
  });
  return { pad, handlers, backNav, blockedPromptOpen };
}
