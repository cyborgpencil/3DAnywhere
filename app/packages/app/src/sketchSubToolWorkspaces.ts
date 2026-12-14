import {
  createElement,
  Fragment,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import type { ModeId, MotionProjectData, NodeId, ToolEvent } from '@3da/core';
import { setGridShown } from '@3da/sketch';
import type {
  ContextMenuAnchor,
  OpenMenuKind,
  RailFlyoutItem,
  SelectModifierOp,
  SelectToolKind,
} from '@3da/ui';
import type { SolidToolsSession } from './solid-tools/useSolidToolsSession';
import type { ParamAddonSession } from './paramAddon/useParamAddonSession';
import type { useConstructSession } from './construct/useConstructSession';
import { useFileWorkspace } from './files/useFileWorkspace';
import { useImageWorkspacePart } from './images/useProjectImageSessions';
import { useArtworkSessions } from './machine/artworkSessions';
import { useMachineExport } from './machine/useMachineExport';
import { cancelBothMeasures } from './measure/measureChrome';
import type { ModelWorkspace } from './model/useModelWorkspace';
import { useModeAndTabHandlers, type ModeUi } from './modeTabHandlers';
import { useMoveFor } from './move/moveWiring';
import type { MoveSession } from './move/useMoveSession';
import { useSketchOnFace } from './sketch-on-face/useSketchOnFace';
import type { OutlinerWorkspace } from './outliner/useOutliner';
import type { PatternSession } from './pattern/usePatternSession';
import type { AppRuntime } from './runtime';
import type { useRuntimeSubscriptions, useToastNotifier } from './sketchControllerHelpers';
import { cancelAnyMove } from './sketchControllerWiring';
import type { SplitSession } from './split/useSplitSession';
import { useTraceSession, type TraceSession } from './svgMode/useTraceSession';
import type { CustomNumberPadBridge, PendingLeave } from './useSketchNumberPad';
import type { useStep2Controller } from './useStep2Controller';

export function collectPadBridges(
  dimBridge: CustomNumberPadBridge,
  modelBridges: readonly CustomNumberPadBridge[],
  deps: {
    readonly move: ReturnType<typeof useMoveFor>;
    readonly split: SplitSession;
    readonly pattern?: PatternSession | undefined;
    readonly artwork: ReturnType<typeof useArtworkSessions>;
    readonly projectImages: ReturnType<typeof useImageWorkspacePart>;
    readonly sketch3dPadBridge?: CustomNumberPadBridge | undefined;
  },
): readonly CustomNumberPadBridge[] {
  return [
    dimBridge,
    ...modelBridges,
    deps.move.bridge,
    deps.split.bridge,
    ...(deps.pattern ? [deps.pattern.bridge] : []),
    ...deps.artwork.bridges,
    deps.projectImages.bridge,
    ...(deps.sketch3dPadBridge ? [deps.sketch3dPadBridge] : []),
  ];
}

export function useUiOverlayState() {
  const [openMenu, setOpenMenu] = useState<OpenMenuKind>('none');
  const [popupCollapsed, setPopupCollapsed] = useState(false);
  const [contextMenuPos, setContextMenuPos] = useState<ContextMenuAnchor | null>(null);
  const [pendingLeave, setPendingLeave] = useState<PendingLeave>(null);
  const [leaveAppPromptOpen, setLeaveAppPromptOpen] = useState(false);
  const [buttonHint, setButtonHint] = useState<string | null>(null);
  const [contextTarget, setContextTarget] = useState<'canvas' | 'selection'>('canvas');
  const [selectToolKind, setSelectToolKind] = useState<SelectToolKind>('click');
  const [selectModifierOp, setSelectModifierOp] = useState<SelectModifierOp>('replace');
  const [paintRadiusPx, setPaintRadiusPx] = useState<number>(24);
  return {
    openMenu,
    setOpenMenu,
    popupCollapsed,
    setPopupCollapsed,
    contextMenuPos,
    setContextMenuPos,
    pendingLeave,
    setPendingLeave,
    leaveAppPromptOpen,
    setLeaveAppPromptOpen,
    buttonHint,
    setButtonHint,
    contextTarget,
    setContextTarget,
    selectToolKind,
    setSelectToolKind,
    selectModifierOp,
    setSelectModifierOp,
    paintRadiusPx,
    setPaintRadiusPx,
  };
}

export function useSyncSketchSelectOptions(
  runtime: AppRuntime,
  uiState: ReturnType<typeof useUiOverlayState>,
): void {
  useEffect(() => {
    runtime.sketchSelection.setSelectOptions({
      toolKind: uiState.selectToolKind,
      modifierOp: uiState.selectModifierOp,
      paintRadiusPx: uiState.paintRadiusPx,
    });
  }, [runtime, uiState.paintRadiusPx, uiState.selectModifierOp, uiState.selectToolKind]);
}

type SubToolWorkspacesArgs = {
  runtime: AppRuntime;
  rt: ReturnType<typeof useRuntimeSubscriptions>;
  modelUi: ModelWorkspace;
  outliner: OutlinerWorkspace;
  split: SplitSession;
  pattern: PatternSession;
  uiMode: 'sketch' | 'part';
  showToast: ReturnType<typeof useToastNotifier>['showToast'];
  clearToast: ReturnType<typeof useToastNotifier>['clearToast'];
  cancelMoveRef: RefObject<() => boolean>;
};

export function useSubToolWorkspaces(args: SubToolWorkspacesArgs) {
  const {
    runtime,
    rt,
    modelUi,
    outliner,
    split,
    pattern,
    uiMode,
    showToast,
    clearToast,
    cancelMoveRef,
  } = args;
  const cancelHatchRef = useRef<() => boolean>(() => false);
  const cancelImagesRef = useRef<() => boolean>(() => false);
  const cancelTraceRef = useRef<() => boolean>(() => false);
  const cancelAllSubTools = () => {
    split.cancelSplit();
    pattern.cancelPattern();
    cancelMoveRef.current();
    cancelHatchRef.current();
    cancelImagesRef.current();
    cancelTraceRef.current();
    machineExport.closeExportMachine();
  };
  const files = useFileWorkspace(
    runtime,
    showToast,
    outliner.selectedNodeId,
    uiMode,
    (target) => {
      cancelAllSubTools();
      modelUi.onExtrudeSvgSketch(target);
    },
    clearToast,
  );
  const machineExport = useMachineExport(
    runtime,
    rt.doc,
    rt.camera,
    rt.viewport,
    outliner.selectedNodeId,
    showToast,
    () => {
      cancelHatchRef.current();
      cancelImagesRef.current();
      cancelTraceRef.current();
    },
  );
  const move = useMoveFor(runtime, modelUi, outliner, showToast);
  cancelMoveRef.current = move.cancel;
  const sessionDeps = {
    runtime,
    doc: rt.doc,
    camera: rt.camera,
    viewport: rt.viewport,
    showToast,
    onBeforeOpen: cancelAllSubTools,
  };
  const artwork = useArtworkSessions({ ...sessionDeps, model: modelUi });
  cancelHatchRef.current = artwork.cancelAll;
  const projectImages = useImageWorkspacePart({
    ...sessionDeps,
    modelUi,
    outlinerSelectedId: outliner.selectedNodeId,
  });
  cancelImagesRef.current = projectImages.cancel;
  const trace = useTraceSession(sessionDeps);
  cancelTraceRef.current = trace.cancelTrace;
  return { files, machineExport, move, artwork, projectImages, trace };
}

export function useControllerModeHandlers(deps: {
  readonly runtime: AppRuntime;
  readonly modelUi: ModelWorkspace;
  readonly outliner: OutlinerWorkspace;
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly move: ReturnType<typeof useMoveFor>;
  readonly split: SplitSession;
  readonly pattern: PatternSession;
  readonly artwork: ReturnType<typeof useArtworkSessions>;
  readonly projectImages: ReturnType<typeof useImageWorkspacePart>;
  readonly trace?: TraceSession | undefined;
  readonly onEnterMode?: ((id: ModeId) => void) | undefined;
  readonly ui: ModeUi & {
    readonly partMeasure: Parameters<typeof cancelBothMeasures>[0];
    readonly aux: { readonly cancel: () => boolean };
  };
}) {
  return useModeAndTabHandlers({
    runtime: deps.runtime,
    modelUi: deps.modelUi,
    outliner: deps.outliner,
    step2: deps.step2,
    ui: deps.ui,
    cancelMove: () => cancelAnyMove(deps.modelUi, deps.move),
    cancelSplit: deps.split.cancelSplit,
    cancelPattern: deps.pattern.cancelPattern,
    cancelHatch: () =>
      deps.artwork.cancelAll() ||
      deps.projectImages.cancel() ||
      (deps.trace?.cancelTrace() ?? false),
    cancelMeasure: () => cancelBothMeasures(deps.ui.partMeasure, deps.ui.aux.cancel),
    onEnterMode: deps.onEnterMode,
  });
}

export function useCollapseOnIdleTool(
  activeToolId: string | null,
  setPopupCollapsed: (v: boolean) => void,
): void {
  useEffect(() => {
    if (!activeToolId) setPopupCollapsed(false);
  }, [activeToolId, setPopupCollapsed]);
}

export function constructActionCallbacks(
  uiState: ReturnType<typeof useUiOverlayState>,
  construct: ReturnType<typeof useConstructSession>,
) {
  return {
    constructOpen: construct.open,
    cancelConstruct: construct.cancel,
    onOpenAddPlane: () => {
      uiState.setOpenMenu('none');
      construct.openAddPlane();
    },
    onOpenAddAxis: () => {
      uiState.setOpenMenu('none');
      construct.openAddAxis();
    },
    onOpenAddPoint: () => {
      uiState.setOpenMenu('none');
      construct.openAddPoint();
    },
  };
}

export function useSketchOnFaceFor(
  runtime: AppRuntime,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  uiMode: 'sketch' | 'part',
  modelUi: ModelWorkspace,
  move: MoveSession,
  ui: {
    readonly openMenu: OpenMenuKind;
    readonly setOpenMenu: (m: OpenMenuKind) => void;
  },
  showToast: (text: string, tone?: 'success' | 'warn') => void,
  onCreate3DSketch?: () => void,
) {
  return useSketchOnFace({
    runtime,
    doc: rt.doc,
    camera: rt.camera,
    viewport: rt.viewport,
    uiMode,
    activeToolId: rt.toolSnapshot.activeToolId,
    toolSnapshot: rt.toolSnapshot,
    extrudeOpen:
      modelUi.extrudeOpen ||
      modelUi.revolveOpen ||
      modelUi.booleanSession.open ||
      modelUi.holeOpen ||
      modelUi.fillet.draft !== null,
    moveOpen: modelUi.moveGizmo.open || move.open,
    built: modelUi.lastRebuild ?? null,
    builtMeshes: modelUi.builtMeshes ?? [],
    solids: modelUi.solids,
    selectedSolids: modelUi.selectedSolids,
    setSelectedSolids: (fn) => {
      modelUi.setSelectedSolids((prev) => [...fn(prev)]);
    },
    openMenu: ui.openMenu,
    setOpenMenu: ui.setOpenMenu,
    onCreate3DSketch,
    showToast,
  });
}

export function useControllerActionRefs() {
  const editSketchRef = useRef<(sketchId: NodeId) => void>(() => undefined);
  const changePlaneOutlinerRef = useRef<(sketchId: NodeId) => void>(() => undefined);
  const extrudeShortcutRef = useRef<() => void>(() => undefined);
  const sketchOnFaceShortcutRef = useRef<(opts?: { readonly silentIfNone?: boolean }) => boolean>(
    () => false,
  );
  const startSketchAnywhereToolRef = useRef<(toolId: string) => void>(() => undefined);
  const start3DSketchRef = useRef<() => void>(() => undefined);
  const sketch3dPadBridgeRef = useRef<CustomNumberPadBridge | null>(null);
  const startChangePlaneRef = useRef<() => void>(() => undefined);
  const ensureDefaultPlaneRef = useRef<() => void>(() => undefined);
  const changePlaneTapRef = useRef<(event: ToolEvent) => boolean>(() => false);
  const svgEnterWithRef = useRef<(fn: () => void) => void>(() => undefined);
  const svgExtrudeRef = useRef<() => void>(() => undefined);
  const animateBoxRef = useRef<(motion: MotionProjectData, title: string) => Promise<void> | void>(
    () => undefined,
  );
  const deleteSelectedFeatureRef = useRef<() => boolean>(() => false);
  const globalUndoRef = useRef<() => void>(() => undefined);
  const globalRedoRef = useRef<() => void>(() => undefined);
  return {
    editSketchRef,
    changePlaneOutlinerRef,
    extrudeShortcutRef,
    sketchOnFaceShortcutRef,
    startSketchAnywhereToolRef,
    start3DSketchRef,
    sketch3dPadBridgeRef,
    startChangePlaneRef,
    ensureDefaultPlaneRef,
    changePlaneTapRef,
    svgEnterWithRef,
    svgExtrudeRef,
    animateBoxRef,
    deleteSelectedFeatureRef,
    globalUndoRef,
    globalRedoRef,
  };
}

function buildPartSketchItems(
  activeToolId: string | null,
  onStartSketchAnywhereTool: ((toolId: string) => void) | undefined,
  onCreate3DSketch: (() => void) | undefined,
): readonly RailFlyoutItem[] | undefined {
  if (!onStartSketchAnywhereTool) return undefined;
  const item = (
    id: string,
    label: string,
    icon: RailFlyoutItem['icon'],
    testId: string,
    shortcut?: string,
  ): RailFlyoutItem => ({
    id,
    label,
    icon,
    shortcut,
    testId,
    active: activeToolId === id,
    tooltip: shortcut
      ? `${label} (${shortcut}) — sketch on any surface`
      : `${label} — sketch on any surface`,
    onChoose: () => {
      onStartSketchAnywhereTool(id);
    },
  });
  return [
    item('sketch.line', 'Line', 'line', 'part-sketch-line', 'L'),
    item('sketch.rect', 'Rectangle', 'rect', 'part-sketch-rect', 'R'),
    item('sketch.circle', 'Circle', 'circle', 'part-sketch-circle', 'C'),
    item('sketch.arc', 'Arc', 'arc', 'part-sketch-arc', 'A'),
    item('sketch.node', 'Node', 'node', 'part-sketch-node', 'N'),
    item('sketch.polygon', 'Polygon', 'polygon', 'part-sketch-polygon'),
    item('sketch.ellipse', 'Ellipse', 'ellipse', 'part-sketch-ellipse'),
    item('sketch.spline', 'Spline', 'spline', 'part-sketch-spline', 'S'),
    ...(onCreate3DSketch
      ? [
          {
            id: 'sketch.new3d',
            label: '3D Sketch',
            icon: 'spline' as const,
            testId: 'part-sketch-3d',
            active: false,
            tooltip: '3D Sketch — draw lines, arcs, and splines freely in 3D space',
            onChoose: onCreate3DSketch,
          },
        ]
      : []),
  ];
}

type ControllerExtraFlagsDeps = {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly ui: {
    readonly openMenu: OpenMenuKind;
    readonly partMeasure: { readonly armed: boolean };
    readonly paintRadiusPx: number;
  };
  readonly ws: {
    readonly artwork: { readonly anyOpen: boolean };
    readonly projectImages: { readonly anyOpen: boolean };
    readonly machineExport: { readonly open: boolean };
    readonly trace: { readonly open: boolean };
    readonly construct: { readonly panelChrome: ReactNode };
    readonly paramAddon: Pick<
      ParamAddonSession,
      'open' | 'panelChrome' | 'partMoreItem' | 'boltMoreItem' | 'nutMoreItem'
    >;
    readonly solidTools: {
      readonly panelChrome: ReactNode;
      readonly open: boolean;
      readonly partMoreItems: SolidToolsSession['partMoreItems'];
    };
  };
  readonly sketchOnFace: ReturnType<typeof useSketchOnFace>;
  readonly cam: { readonly active: boolean };
  readonly meshMode?: { readonly active: boolean } | undefined;
  readonly modeHandlers: {
    readonly onSelectModeSketch: () => void;
    readonly startSketchAnywhereTool?: ((toolId: string) => void) | undefined;
  };
  readonly onCreate3DSketch?: (() => void) | undefined;
};

export function buildControllerExtraFlags(deps: ControllerExtraFlagsDeps) {
  const { rt, ui, ws, sketchOnFace, cam, meshMode } = deps;
  return {
    blocked:
      ui.openMenu !== 'none' ||
      ui.partMeasure.armed ||
      ws.artwork.anyOpen ||
      ws.projectImages.anyOpen ||
      ws.machineExport.open ||
      ws.trace.open ||
      ws.paramAddon.open ||
      cam.active ||
      Boolean(meshMode?.active),
    camActive: cam.active,
    meshActive: Boolean(meshMode?.active),
    showLockedViewGrid: rt.snapSettings.showGrid,
    onToggleLockedViewGrid: () => {
      deps.runtime.snapSettings.update((s) => setGridShown(s, !s.showGrid));
    },
    onSwitchToSketch: deps.modeHandlers.onSelectModeSketch,
    constructChrome: createElement(
      Fragment,
      null,
      ws.construct.panelChrome,
      ws.paramAddon.panelChrome,
    ),
    solidToolsChrome: ws.solidTools.panelChrome,
    solidToolsOpen: ws.solidTools.open,
    partSketchItems: buildPartSketchItems(
      rt.toolSnapshot.activeToolId,
      deps.modeHandlers.startSketchAnywhereTool,
      deps.onCreate3DSketch,
    ),
    partMoreItems: [
      ...ws.solidTools.partMoreItems,
      ...(ws.paramAddon.partMoreItem ? [ws.paramAddon.partMoreItem] : []),
      ...(ws.paramAddon.boltMoreItem ? [ws.paramAddon.boltMoreItem] : []),
      ...(ws.paramAddon.nutMoreItem ? [ws.paramAddon.nutMoreItem] : []),
    ],
    paintRadiusPx: ui.paintRadiusPx,
    newSketchPick:
      ui.openMenu === 'new-sketch'
        ? {
            onHover: sketchOnFace.onNewSketchCanvasHover,
            onTap: sketchOnFace.onNewSketchCanvasTap,
          }
        : undefined,
  };
}
