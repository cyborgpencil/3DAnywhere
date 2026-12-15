import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { NodeId, Tool } from '@3da/core';
import { useBackNavigation, type OpenMenuKind, type RenderGhostFlatBody } from '@3da/ui';
import { DIMENSION_TOOL_ID } from '../../features/dimensions/src/index';
import type { useDeviceUiSettings } from './deviceUiSettings';
import type { ModelWorkspace } from './model/useModelWorkspace';
import type { MoveSession } from './move/useMoveSession';
import { useGhostFlatBodies } from './modeView/useModeView';
import type { AppRuntime } from './runtime';
import type { useSketchOnFace } from './sketch-on-face/useSketchOnFace';
import {
  buildBlockedMovePromptProps,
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
import type { LiveSketchSceneParams } from './camera/LiveSketchSceneSlot';
import { useNumberPadControls, type CustomNumberPadBridge } from './useSketchNumberPad';
import type { useStep2Controller } from './useStep2Controller';
import type { SketchToolHandlers } from './sketchControllerHelpers';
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

type ViewportUiInputs = {
  readonly aux: {
    readonly hint: string | null;
    readonly constructArmed?: boolean | undefined;
    readonly measureArmed?: boolean | undefined;
  };
  readonly partMeasure?: { readonly hint: string | null } | undefined;
};

function buildBaseSceneParams(
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  step2: ReturnType<typeof useStep2Controller>,
  ui: ViewportUiInputs,
  moveIds: readonly string[],
  referenceBroken: boolean,
  tintByLayer: boolean,
  suppressIdleHover: boolean,
  moveEntityPreview?: Parameters<typeof buildSketchViewportModel>[0]['moveEntityPreview'],
  showGridOverride?: boolean,
  selectedImageIds?: readonly NodeId[],
  imagePreview: Parameters<typeof buildSketchImageRenderables>[5] = null,
) {
  return {
    doc: rt.doc,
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
    auxPickActive: Boolean(ui.aux.constructArmed) || Boolean(ui.aux.measureArmed),
    moveHighlightIds: moveIds,
    moveEntityPreview,
    referenceBroken,
    tintByLayer,
    suppressIdleHover,
    imageEntries: rt.imageEntries,
    imagePreview,
    selectedImageIds,
  };
}

function viewportModelWithBase(
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  base: ReturnType<typeof buildBaseSceneParams>,
  ghostFlat?: { readonly bodies: readonly RenderGhostFlatBody[]; readonly transform: string },
) {
  const selectedImgSet =
    base.selectedImageIds && base.selectedImageIds.length > 0
      ? new Set(base.selectedImageIds)
      : undefined;
  const vm = buildSketchViewportModel({
    ...base,
    camera: rt.camera,
    images: buildSketchImageRenderables(
      rt.doc,
      getActivePlaneFrame(rt.doc),
      rt.camera,
      rt.viewport,
      base.imageEntries,
      base.imagePreview,
      selectedImgSet,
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

export function viewportModelFor(
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  step2: ReturnType<typeof useStep2Controller>,
  ui: ViewportUiInputs,
  moveIds: readonly string[],
  referenceBroken = false,
  tintByLayer = false,
  suppressIdleHover = false,
  moveEntityPreview?: Parameters<typeof buildSketchViewportModel>[0]['moveEntityPreview'],
  ghostFlat?: { readonly bodies: readonly RenderGhostFlatBody[]; readonly transform: string },
  imagePreview: Parameters<typeof buildSketchImageRenderables>[5] = null,
  showGridOverride?: boolean,
  selectedImageIds?: readonly NodeId[],
) {
  const base = buildBaseSceneParams(
    rt,
    step2,
    ui,
    moveIds,
    referenceBroken,
    tintByLayer,
    suppressIdleHover,
    moveEntityPreview,
    showGridOverride,
    selectedImageIds,
    imagePreview,
  );
  return viewportModelWithBase(rt, base, ghostFlat);
}

export function useViewportModelFor(
  runtime: AppRuntime,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  step2: ReturnType<typeof useStep2Controller>,
  ui: ViewportUiInputs,
  uiMode: 'sketch' | 'part',
  modelUi: ModelWorkspace,
  moveIds: readonly string[],
  referenceBroken: boolean,
  machineOpen: boolean,
  artworkOpen: boolean,
  moveEntityPreview?: Parameters<typeof buildSketchViewportModel>[0]['moveEntityPreview'],
  showGridOverride?: boolean,
  selectedImageIds?: readonly NodeId[],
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
  const base = buildBaseSceneParams(
    rt,
    step2,
    ui,
    moveIds,
    referenceBroken,
    machineOpen,
    artworkOpen || machineOpen,
    moveEntityPreview,
    showGridOverride,
    selectedImageIds,
    imagePreview,
  );
  const vm = viewportModelWithBase(rt, base, ghostFlat ?? undefined);
  const sceneParams: LiveSketchSceneParams = { ...base, ghostFlatBodies: ghostFlat?.bodies };
  return { ...vm, sceneParams };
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
    selectionFilters: modelUi.filters,
    extrudeOpen:
      modelUi.extrudeOpen ||
      modelUi.revolveOpen ||
      modelUi.holeOpen ||
      modelUi.fillet.draft !== null,
  };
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
    onChangeSketchViewPlane: sketchOnFace.onChangeSketchViewPlane,
    onChangeSketchPlane: sketchOnFace.onChangeSketchPlane,
    autoPlanePreview: sketchOnFace.autoPlanePreview,
  };
}

export { commandSearchFor, type CommandSearchContext } from './sketchCommandSearch';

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

function useClearToastOnPopupOpen(
  padState: unknown,
  openMenu: OpenMenuKind,
  editingDim: unknown,
  clearToast: (() => void) | undefined,
): void {
  useEffect(() => {
    if (padState !== null || openMenu !== 'none' || editingDim !== null) {
      clearToast?.();
    }
  }, [clearToast, editingDim, openMenu, padState]);
}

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
  readonly sketch3dPadBridge?: CustomNumberPadBridge | undefined;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly clearToast?: (() => void) | undefined;
  readonly uiState: ReturnType<typeof useUiOverlayState>;
  readonly ensureDefaultPlaneForTypedApply?: (() => void) | undefined;
  readonly onUndoOverride?: (() => void) | undefined;
  readonly onRedoOverride?: (() => void) | undefined;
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
  const syncActive =
    deps.move.open ||
    deps.split.open ||
    Boolean(deps.pattern?.open) ||
    deps.artwork.anyOpen ||
    deps.projectImages.anyOpen;
  useMoveChromeSync(syncActive, deps.uiState.setOpenMenu, pad.clearPad);
  useClearToastOnPopupOpen(
    pad.padState,
    deps.uiState.openMenu,
    deps.step2.effectiveEditingDim,
    deps.clearToast,
  );
  useReferenceDimensionAutoOpen(deps.rt, pad);
  const handlers = useSketchToolHandlers({
    runtime: deps.runtime,
    pad,
    step2: deps.step2,
    cancelMove: () => cancelAnyMove(deps.modelUi, deps.move),
    cancelHatch: deps.artwork.cancelAll,
    showToast: deps.showToast,
    clearToast: deps.clearToast,
    ensureDefaultPlaneForTypedApply: deps.ensureDefaultPlaneForTypedApply,
    onUndoOverride: deps.onUndoOverride,
    onRedoOverride: deps.onRedoOverride,
    ...deps.uiState,
  });
  return {
    pad,
    handlers,
    ...useBackNavFor({ runtime: deps.runtime, rt: deps.rt, pad, uiState: deps.uiState, handlers }),
  };
}
