import {
  applyViewGestureToCamera,
  isDrawNodeEffectivelyLocked,
  isFeatureEnabled,
  type AppActionId,
  type DocumentStore,
  type NormalizedIntent,
  type Point2D,
  type ToolEvent,
  type ToolManager,
  type Unsubscribe,
  type Vec2Mm,
} from '@3da/core';
import type { IdleNodeController } from '../../features/close-gap/src/index';
import { panCameraInViewPlane, zoomCameraAtCursor } from '../../features/view-cube/src/index';
import { cancelCameraAnimation } from './cameraAnimation';
import { notifyLockedSketchEdit } from './draw/drawLayersState';
import type { CanvasSize, HarnessCounts } from './runtime';
import { CANVAS_PX_PER_MM } from './sketchProjection';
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
  zoomToCursor: boolean,
  isViewLocked: boolean,
  onCameraOrbit: (() => void) | undefined,
): void {
  cancelCameraAnimation();
  const cam = store.getCamera();
  if (event.kind === 'pan' || (event.kind === 'orbit' && isViewLocked)) {
    store.setCamera(panCameraInViewPlane(cam, event.delta, CANVAS_PX_PER_MM), { batch: true });
    return;
  }
  if (event.kind === 'zoom') {
    const focal = zoomToCursor
      ? event.center
      : { x: canvasSize.width / 2, y: canvasSize.height / 2 };
    store.setCamera(
      zoomCameraAtCursor(cam, event.scaleFactor, focal, canvasSize, CANVAS_PX_PER_MM),
      { batch: true },
    );
    return;
  }
  // Only 'orbit' reaches here; 'pan' and 'zoom' return above.
  onCameraOrbit?.();
  store.setCamera(applyViewGestureToCamera(cam, event), { batch: true });
}

function isLockedActiveSketchBlock(store: DocumentStore, event: ToolEvent): boolean {
  if (!isFeatureEnabled('drawMode')) return false;
  if (
    event.kind !== 'tap' &&
    event.kind !== 'doubleTap' &&
    event.kind !== 'dragStart' &&
    event.kind !== 'dragMove' &&
    event.kind !== 'dragEnd'
  ) {
    return false;
  }
  const doc = store.getDocument();
  return doc.activeSketchId !== null && isDrawNodeEffectivelyLocked(doc, doc.activeSketchId);
}

function dispatchToolEvent(
  deps: {
    readonly store: DocumentStore;
    readonly toolManager: ToolManager;
    readonly idleNodeController: IdleNodeController;
    readonly sketchSelection: SketchSelection;
    readonly projectToSketch: (pt: Point2D) => Vec2Mm;
    readonly tracker: { readonly recordToolEvent: (nextHover: Vec2Mm | null | undefined) => void };
    readonly getTapInterceptor: () => ((event: ToolEvent) => boolean) | null;
    readonly getSketch3DEventInterceptor?:
      (() => ((event: ToolEvent) => boolean) | null) | undefined;
    readonly getToolEventInterceptor: () => ((event: ToolEvent) => boolean) | null;
    readonly getHoverObserver: () => ((event: ToolEvent) => void) | null;
  },
  event: ToolEvent,
): boolean {
  if (isLockedActiveSketchBlock(deps.store, event)) {
    if (event.kind === 'tap' || event.kind === 'dragStart') {
      notifyLockedSketchEdit();
    }
    return true;
  }
  if (event.kind === 'tap' && deps.getTapInterceptor()?.(event)) {
    deps.tracker.recordToolEvent(undefined);
    return true;
  }
  if (deps.getSketch3DEventInterceptor?.()?.(event)) {
    deps.tracker.recordToolEvent(undefined);
    return true;
  }
  if (deps.toolManager.getActiveTool() !== null) {
    if (deps.getToolEventInterceptor()?.(event)) {
      deps.tracker.recordToolEvent(undefined);
      return true;
    }
    deps.sketchSelection.clear();
    deps.toolManager.handleInput(event);
  } else {
    const consumed = deps.sketchSelection.handle(event);
    if (!consumed) {
      deps.idleNodeController.handleInput(event);
      if (event.kind === 'tap') deps.sketchSelection.syncTap(event.position);
    }
    if (event.kind === 'hover' || event.kind === 'hoverEnd') deps.getHoverObserver()?.(event);
  }
  const nextHover =
    event.kind === 'hover'
      ? deps.projectToSketch(event.position)
      : event.kind === 'hoverEnd'
        ? null
        : undefined;
  deps.tracker.recordToolEvent(nextHover);
  return true;
}

export function createRuntimeDispatcher(deps: {
  readonly store: DocumentStore;
  readonly toolManager: ToolManager;
  readonly idleNodeController: IdleNodeController;
  readonly sketchSelection: SketchSelection;
  readonly projectToSketch: (pt: Point2D) => Vec2Mm;
  readonly getCanvasSize: () => CanvasSize;
  readonly getZoomToCursor?: (() => boolean) | undefined;
  readonly isCameraLocked?: (() => boolean) | undefined;
  readonly isViewLocked?: (() => boolean) | undefined;
  readonly onCameraOrbit?: (() => void) | undefined;
  readonly tracker: {
    readonly recordToolEvent: (nextHover: Vec2Mm | null | undefined) => void;
    readonly recordViewEvent: () => void;
  };
  readonly getActionHandler: () => ((action: AppActionId) => boolean) | null;
  readonly getTapInterceptor: () => ((event: ToolEvent) => boolean) | null;
  readonly getSketch3DEventInterceptor?: (() => ((event: ToolEvent) => boolean) | null) | undefined;
  readonly getToolEventInterceptor: () => ((event: ToolEvent) => boolean) | null;
  readonly getHoverObserver: () => ((event: ToolEvent) => void) | null;
  readonly deleteSelectedIdleNode: () => boolean;
}): (intent: NormalizedIntent) => boolean {
  return (intent) => {
    if (intent.channel === 'tool') return dispatchToolEvent(deps, intent.event);
    if (intent.channel === 'view') {
      if (deps.isCameraLocked?.()) {
        return true;
      }
      applyViewIntent(
        deps.store,
        intent.event,
        deps.getCanvasSize(),
        deps.getZoomToCursor?.() ?? true,
        deps.isViewLocked?.() ?? false,
        deps.onCameraOrbit,
      );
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
  let sketch3DEventInterceptor: ((event: ToolEvent) => boolean) | null = null;
  let toolEventInterceptor: ((event: ToolEvent) => boolean) | null = null;
  let hoverObserver: ((event: ToolEvent) => void) | null = null;
  return {
    getActionHandler: () => actionHandler,
    getTapInterceptor: () => tapInterceptor,
    getSketch3DEventInterceptor: () => sketch3DEventInterceptor,
    getToolEventInterceptor: () => toolEventInterceptor,
    getHoverObserver: () => hoverObserver,
    setActionHandler: (handler: typeof actionHandler) => {
      actionHandler = handler;
    },
    setTapInterceptor: (handler: typeof tapInterceptor) => {
      tapInterceptor = handler;
    },
    setSketch3DEventInterceptor: (handler: typeof sketch3DEventInterceptor) => {
      sketch3DEventInterceptor = handler;
    },
    setToolEventInterceptor: (handler: typeof toolEventInterceptor) => {
      toolEventInterceptor = handler;
    },
    setHoverObserver: (handler: typeof hoverObserver) => {
      hoverObserver = handler;
    },
    runAction: (action: AppActionId): boolean => actionHandler?.(action) ?? false,
  };
}

/** Tracks tool event and view gesture counts for deterministic UI telemetry/tests. */
export function createHarnessTracker(options?: {
  readonly shouldBatchViewEvents?: () => boolean;
  readonly requestFrame?: (cb: () => void) => number;
}) {
  let counts: HarnessCounts = { toolEventCount: 0, viewGestureCount: 0, lastHoverMm: null };
  const listeners = new Set<() => void>();
  let viewRafHandle: number | null = null;
  const reqFrame =
    options?.requestFrame ??
    (typeof globalThis.requestAnimationFrame === 'function'
      ? (cb: () => void) =>
          globalThis.requestAnimationFrame(() => {
            cb();
          })
      : null);
  const notify = (): void => {
    for (const listener of [...listeners]) {
      listener();
    }
  };
  return {
    getCounts: (): HarnessCounts => counts,
    subscribe: (listener: () => void): Unsubscribe => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    recordToolEvent: (nextHover: Vec2Mm | null | undefined): void => {
      counts = {
        ...counts,
        toolEventCount: counts.toolEventCount + 1,
        lastHoverMm: nextHover === undefined ? counts.lastHoverMm : nextHover,
      };
      notify();
    },
    recordViewEvent: (): void => {
      counts = { ...counts, viewGestureCount: counts.viewGestureCount + 1 };
      if (options?.shouldBatchViewEvents?.() && reqFrame) {
        if (viewRafHandle === null) {
          viewRafHandle = reqFrame(() => {
            viewRafHandle = null;
            notify();
          });
        }
        return;
      }
      notify();
    },
    reset: (): void => {
      if (viewRafHandle !== null && typeof globalThis.cancelAnimationFrame === 'function') {
        globalThis.cancelAnimationFrame(viewRafHandle);
        viewRafHandle = null;
      }
      counts = { toolEventCount: 0, viewGestureCount: 0, lastHoverMm: null };
      notify();
    },
  };
}
