import { createElement, Fragment, useEffect, type ReactNode } from 'react';
import type { CameraState, ProjectDocument } from '@3da/core';
import { useLiveOverlayCamera } from '../camera/useCameraSelectors';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import { routeMoveStart } from '../move/moveWiring';
import type { MoveSession } from '../move/useMoveSession';
import type { PartMeasureSession } from '../measure/useMeasureElements';
import type { AppRuntime } from '../runtime';
import type { useSketchAuxTools } from '../sketchAux';
import {
  buildRailAndMenuCallbacks,
  type SketchToolHandlers,
  type useUiOverlayState,
} from '../sketchControllerHelpers';
import type { useNumberPadControls } from '../useSketchNumberPad';
import type { useStep2Controller } from '../useStep2Controller';
import { getLoadedWorldView } from '../world/worldViewLoader';
import { useAlignSession, type AlignSession } from './useAlignSession';

export type { AlignSession } from './useAlignSession';

/** Hooks Part-mode Align and auto-cancels when any other Part dialog opens. */
export function usePartAlignForController(deps: {
  readonly runtime: AppRuntime;
  readonly modelUi: ModelWorkspace;
  readonly uiMode: 'sketch' | 'part';
  readonly splitOpen: boolean;
  readonly patternOpen?: boolean | undefined;
  readonly onBeforeOpen: () => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}): AlignSession {
  const align = useAlignSession(
    deps.runtime,
    deps.modelUi,
    deps.uiMode,
    deps.onBeforeOpen,
    deps.showToast,
  );
  const { modelUi, splitOpen, patternOpen } = deps;
  const anyOtherDialogOpen =
    modelUi.extrudeOpen ||
    modelUi.revolveOpen ||
    modelUi.booleanSession.open ||
    modelUi.moveGizmo.open ||
    splitOpen ||
    Boolean(patternOpen) ||
    modelUi.holeOpen ||
    modelUi.fillet.draft !== null;
  const { cancel } = align;
  useEffect(() => {
    if (anyOtherDialogOpen) cancel();
  }, [anyOtherDialogOpen, cancel]);
  return align;
}

function LiveAlignOverlayLayer(props: {
  readonly mod: NonNullable<AlignSession['module']>;
  readonly open: boolean;
  readonly result: AlignSession['result'];
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
}): ReactNode {
  const liveCamera = useLiveOverlayCamera(props.camera);
  const worldView = getLoadedWorldView();
  const projectPoint = (pt: { readonly x: number; readonly y: number; readonly z: number }) =>
    worldView
      ? worldView.projectWorldToScreen(pt, liveCamera, props.viewport)
      : { x: 0, y: 0, visible: false };
  return createElement(props.mod.AlignOverlayLayer, {
    open: props.open,
    result: props.result,
    viewport: props.viewport,
    displayUnit: props.doc.units.displayUnit,
    projectPoint,
  });
}

/** Adds the lazy Align guide overlay (`align-guide-overlay`) and Align panel (`align-panel`). */
export function withAlignLayer<
  T extends { readonly canvasUnderlay: ReactNode; readonly viewChrome?: ReactNode },
>(
  chrome: T,
  rt: {
    readonly doc: ProjectDocument;
    readonly camera: CameraState;
    readonly viewport: { readonly width: number; readonly height: number };
  },
  align?: AlignSession,
  sketchChrome?: { readonly guide?: ReactNode; readonly panel?: ReactNode },
): T {
  const withSketch = (node: T): T =>
    sketchChrome?.guide || sketchChrome?.panel
      ? {
          ...node,
          canvasUnderlay: createElement(
            Fragment,
            null,
            node.canvasUnderlay,
            sketchChrome.guide ?? null,
          ),
          viewChrome: createElement(Fragment, null, node.viewChrome, sketchChrome.panel ?? null),
        }
      : node;
  if (!align || !align.open || !align.module) return withSketch(chrome);
  const mod = align.module;
  return withSketch({
    ...chrome,
    canvasUnderlay: createElement(
      Fragment,
      null,
      chrome.canvasUnderlay,
      createElement(LiveAlignOverlayLayer, {
        key: 'align-guide',
        mod,
        open: align.open,
        result: align.result,
        doc: rt.doc,
        camera: rt.camera,
        viewport: rt.viewport,
      }),
    ),
    viewChrome: createElement(
      Fragment,
      null,
      chrome.viewChrome,
      createElement(mod.AlignPanel, {
        key: 'align-panel',
        open: align.open,
        pickingSlot: align.pickingSlot,
        fromRef: align.fromRef,
        toRef: align.toRef,
        extraMovingCount: align.extraMovingCount,
        mode: align.mode,
        options: align.options,
        result: align.result,
        sameBodyHint: align.sameBodyHint,
        displayUnit: rt.doc.units.displayUnit,
        onSelectSlot: align.selectSlot,
        onUpdateOptions: align.updateOptions,
        onApply: align.apply,
        onCancel: align.cancel,
      }),
    ),
  });
}

type AlignRailSession = {
  readonly open: boolean;
  readonly canOpen: boolean;
  readonly tooltip: string;
  readonly start: () => void;
  readonly cancel?: () => boolean;
};

/** Builds right-rail Align callbacks. Sketch and Part both keep the button on the rail. */
export function buildAlignRailCallbacks(
  partAlign: AlignRailSession | undefined,
  sketchAlign: AlignRailSession | undefined,
  uiMode: 'sketch' | 'part',
  onBeforeOpen: () => void,
) {
  const sketchMode = uiMode === 'sketch';
  const session = sketchMode ? sketchAlign : partAlign;
  return {
    onAlign: session
      ? () => {
          onBeforeOpen();
          if (sketchMode) partAlign?.cancel?.();
          else sketchAlign?.cancel?.();
          session.start();
        }
      : undefined,
    alignActive: Boolean(session?.open),
    canAlign: Boolean(session?.canOpen),
    alignTooltip: session?.tooltip,
  };
}

/** Assembles right-rail and top-level menu callbacks, including Part Measure and Align. */
export function railCallbacksFor(
  runtime: AppRuntime,
  ui: ReturnType<typeof useUiOverlayState> & {
    readonly pad: ReturnType<typeof useNumberPadControls>;
    readonly handlers: SketchToolHandlers;
    readonly aux: ReturnType<typeof useSketchAuxTools>;
    readonly partMeasure: PartMeasureSession;
    readonly partAlign?: AlignRailSession | undefined;
    readonly sketchAlign?: AlignRailSession | undefined;
  },
  step2: ReturnType<typeof useStep2Controller>,
  modelUi: ModelWorkspace,
  move: MoveSession,
  uiMode: 'sketch' | 'part',
  clearToast?: () => void,
) {
  const onBeforeAlign = () => {
    ui.aux.cancel();
    ui.partMeasure.cancel();
    ui.handlers.requestLeaveOrSwitch(null);
  };
  return buildRailAndMenuCallbacks({
    runtime,
    setOpenMenu: ui.setOpenMenu,
    pad: ui.pad,
    step2,
    handlers: ui.handlers,
    solids: modelUi.solids,
    clearToast,
    onMeasure: () => {
      ui.partAlign?.cancel?.();
      ui.sketchAlign?.cancel?.();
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
    ...buildAlignRailCallbacks(ui.partAlign, ui.sketchAlign, uiMode, onBeforeAlign),
    constructActive: ui.aux.constructArmed,
    onMove: () => {
      routeMoveStart(modelUi, move);
    },
    moveActive: move.open || modelUi.moveGizmo.open,
  });
}

/** Injects Align hover/pick handlers into `modelUi.renderSelectLayer` and highlights hovered entity. */
export function withAlignModelUi(modelUi: ModelWorkspace, align: AlignSession): ModelWorkspace {
  if (!align.open) return modelUi;
  return {
    ...modelUi,
    hoveredSolids: align.hoveredRef ? [align.hoveredRef] : [],
    selectionBar: null,
    selectionBarVisible: false,
    renderSelectLayer: (options) =>
      modelUi.renderSelectLayer({
        ...options,
        alignActive: true,
        onAlignHover: align.onHoverHit,
        onAlignPick: (hit, point) => {
          align.onPickHit(hit, point);
        },
      }),
  };
}
