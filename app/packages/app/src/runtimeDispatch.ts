import {
  applyViewGestureToCamera,
  type AppActionId,
  type DocumentStore,
  type NormalizedIntent,
  type Point2D,
  type ToolEvent,
  type ToolManager,
  type Vec2Mm,
} from '@3da/core';
import type { IdleNodeController } from '../../features/close-gap/src/index';
import { computePanCamera, computeZoomAtCursor } from '@3da/ui';
import { panCameraInViewPlane, viewModeFromCamera } from '../../features/view-cube/src/index';
import { cancelCameraAnimation } from './cameraAnimation';
import type { CanvasSize } from './runtime';
import { CANVAS_PX_PER_MM, getActivePlaneFrame } from './sketchProjection';
import type { SketchSelection } from './sketchSelection';

export const ACTION_TO_TOOL_ID: Readonly<Partial<Record<AppActionId, string>>> = {
  'tool.line': 'sketch.line',
  'tool.rect': 'sketch.rect',
  'tool.circle': 'sketch.circle',
  'tool.arc': 'sketch.arc',
  'tool.polygon': 'sketch.polygon',
  'tool.ellipse': 'sketch.ellipse',
  'tool.spline': 'sketch.spline',
  'tool.mirror': 'sketch.mirror',
  'tool.trim': 'sketch.trim',
  'tool.node': 'sketch.node',
  'tool.dimension': 'dimensions.dimension',
  'tool.constrain': '3d-view.constrain',
};

function handleDefaultActionIntent(
  toolManager: ToolManager,
  idleNodeController: IdleNodeController,
  deleteSelected: () => boolean,
  action: AppActionId,
): boolean {
  const mappedToolId = ACTION_TO_TOOL_ID[action];
  if (mappedToolId && toolManager.getActiveTool()?.id !== mappedToolId) {
    idleNodeController.clearSelection();
    toolManager.activate(mappedToolId);
    return true;
  }
  switch (action) {
    case 'edit.undo':
      return toolManager.stepBack() !== 'noop';
    case 'edit.redo':
      return toolManager.stepForward() !== 'noop';
    case 'edit.delete':
      return deleteSelected();
    case 'session.apply':
      return toolManager.apply();
    case 'session.cancel':
      if (toolManager.getActiveTool() === null) return false;
      toolManager.cancel();
      return true;
    case 'tool.leave':
      if (toolManager.getActiveTool() === null) return false;
      toolManager.deactivate();
      return true;
    default:
      return false;
  }
}

function applyViewIntent(
  store: DocumentStore,
  event: Extract<NormalizedIntent, { channel: 'view' }>['event'],
  canvasSize: CanvasSize,
): void {
  cancelCameraAnimation();
  const cam = store.getCamera();
  const inSketch =
    viewModeFromCamera(cam, getActivePlaneFrame(store.getDocument()).normal) === 'sketch';
  if (event.kind === 'orbit') {
    store.setCamera(applyViewGestureToCamera(cam, event));
    return;
  }
  if (inSketch && event.kind === 'pan') {
    store.setCamera(computePanCamera(cam, event.delta, CANVAS_PX_PER_MM));
    return;
  }
  if (inSketch && event.kind === 'zoom') {
    store.setCamera(
      computeZoomAtCursor(cam, event.scaleFactor, event.center, canvasSize, CANVAS_PX_PER_MM),
    );
    return;
  }
  if (event.kind === 'pan') {
    store.setCamera(panCameraInViewPlane(cam, event.delta, CANVAS_PX_PER_MM));
    return;
  }
  store.setCamera(applyViewGestureToCamera(cam, event));
}

export function createRuntimeDispatcher(deps: {
  readonly store: DocumentStore;
  readonly toolManager: ToolManager;
  readonly idleNodeController: IdleNodeController;
  readonly sketchSelection: SketchSelection;
  readonly projectToSketch: (pt: Point2D) => Vec2Mm;
  readonly getCanvasSize: () => CanvasSize;
  readonly tracker: {
    readonly recordToolEvent: (nextHover: Vec2Mm | null | undefined) => void;
    readonly recordViewEvent: () => void;
  };
  readonly getActionHandler: () => ((action: AppActionId) => boolean) | null;
  readonly getTapInterceptor: () => ((event: ToolEvent) => boolean) | null;
  readonly getHoverObserver: () => ((event: ToolEvent) => void) | null;
  readonly deleteSelectedIdleNode: () => boolean;
}): (intent: NormalizedIntent) => boolean {
  return (intent) => {
    if (intent.channel === 'tool') {
      if (intent.event.kind === 'tap' && deps.getTapInterceptor()?.(intent.event)) {
        deps.tracker.recordToolEvent(undefined);
        return true;
      }
      if (deps.toolManager.getActiveTool() !== null) {
        deps.sketchSelection.clear();
        deps.toolManager.handleInput(intent.event);
      } else {
        const consumed = deps.sketchSelection.handle(intent.event);
        if (!consumed) {
          deps.idleNodeController.handleInput(intent.event);
          if (intent.event.kind === 'tap') deps.sketchSelection.syncTap(intent.event.position);
        }
        if (intent.event.kind === 'hover' || intent.event.kind === 'hoverEnd') {
          deps.getHoverObserver()?.(intent.event);
        }
      }
      const nextHover =
        intent.event.kind === 'hover'
          ? deps.projectToSketch(intent.event.position)
          : intent.event.kind === 'hoverEnd'
            ? null
            : undefined;
      deps.tracker.recordToolEvent(nextHover);
      return true;
    }
    if (intent.channel === 'view') {
      applyViewIntent(deps.store, intent.event, deps.getCanvasSize());
      deps.tracker.recordViewEvent();
      return true;
    }
    const handler = deps.getActionHandler();
    if (handler) {
      return handler(intent.action);
    }
    return handleDefaultActionIntent(
      deps.toolManager,
      deps.idleNodeController,
      deps.deleteSelectedIdleNode,
      intent.action,
    );
  };
}

/** The handlers the UI registers on the runtime: actions, tap interception and idle hover. */
export function createRuntimeHooks() {
  let actionHandler: ((action: AppActionId) => boolean) | null = null;
  let tapInterceptor: ((event: ToolEvent) => boolean) | null = null;
  let hoverObserver: ((event: ToolEvent) => void) | null = null;
  return {
    getActionHandler: () => actionHandler,
    getTapInterceptor: () => tapInterceptor,
    getHoverObserver: () => hoverObserver,
    setActionHandler: (handler: typeof actionHandler) => {
      actionHandler = handler;
    },
    setTapInterceptor: (handler: typeof tapInterceptor) => {
      tapInterceptor = handler;
    },
    setHoverObserver: (handler: typeof hoverObserver) => {
      hoverObserver = handler;
    },
    runAction: (action: AppActionId): boolean => actionHandler?.(action) ?? false,
  };
}
