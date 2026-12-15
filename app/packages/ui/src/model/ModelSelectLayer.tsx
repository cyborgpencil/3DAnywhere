import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  SelectShapesOverlay,
  type OverlayCirclePx,
  type OverlayPointPx,
} from '../rails/SelectShapesOverlay';
import type { SelectModifierOp, SelectToolKind } from '../rails/SelectToolPopup';
import './model-chrome.css';

export type ModelSelectBox = {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
};

export type ModelSelectMode = 'replace' | 'add' | 'toggle' | 'subtract';

export type ModelSelectLayerProps = {
  readonly enabled: boolean;
  readonly suppressed?: boolean | undefined;
  readonly selectToolKind?: SelectToolKind | undefined;
  readonly selectModifierOp?: SelectModifierOp | undefined;
  readonly paintRadiusPx?: number | undefined;
  readonly onTap: (point: { x: number; y: number }, mode: ModelSelectMode) => void;
  readonly multi: boolean;
  readonly onBox: (box: ModelSelectBox, mode: ModelSelectMode) => void;
  readonly onCircle?: ((circle: OverlayCirclePx, mode: ModelSelectMode) => void) | undefined;
  readonly onLasso?:
    ((polygon: readonly OverlayPointPx[], mode: ModelSelectMode) => void) | undefined;
  readonly onPaintStroke?:
    | ((points: readonly OverlayPointPx[], radiusPx: number, mode: ModelSelectMode) => void)
    | undefined;
  readonly onDoubleClick?: ((point: { x: number; y: number }) => void) | undefined;
  readonly onHover?:
    ((point: { x: number; y: number }, source?: 'pointer' | 'touch') => void) | undefined;
  readonly isTouch?: (() => boolean) | undefined;
  readonly onHoverEnd?: (() => void) | undefined;
  readonly onLongPress?:
    ((point: { readonly x: number; readonly y: number }, coarse: boolean) => void) | undefined;
};

function useEscapeClearsDrag(armed: boolean, clearDrag: () => void): void {
  const clearRef = useRef(clearDrag);
  clearRef.current = clearDrag;
  useEffect(() => {
    if (!armed) return undefined;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      clearRef.current();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [armed]);
}

function selectMode(
  event: { readonly shiftKey: boolean; readonly ctrlKey: boolean; readonly metaKey: boolean },
  multi: boolean,
  op: SelectModifierOp | undefined,
): ModelSelectMode {
  if (event.ctrlKey || event.metaKey) return 'subtract';
  if (event.shiftKey || multi) return 'add';
  return op ?? 'replace';
}

function localPoint(event: ReactPointerEvent<HTMLDivElement>): OverlayPointPx {
  const rect = event.currentTarget.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function useHoldHover(props: ModelSelectLayerProps) {
  const held = useRef(false);
  return {
    begin: (point: OverlayPointPx): void => {
      held.current = props.isTouch?.() === true;
      if (held.current) props.onHover?.(point, 'touch');
    },
    hold: (point: OverlayPointPx): void => {
      if (held.current) props.onHover?.(point, 'touch');
    },
    end: (): void => {
      if (!held.current) return;
      held.current = false;
      props.onHoverEnd?.();
    },
  };
}

const HOLD_SLOP_PX = 8;
const LONG_PRESS_MS = 450;
const CONTEXTMENU_SUPPRESS_MS = 800;

function useSelectLayerLongPress(args: {
  readonly enabled: boolean;
  readonly suppressed: boolean | undefined;
  readonly onLongPress: ModelSelectLayerProps['onLongPress'];
  readonly onFireCleanup: (pointerId: number) => void;
}) {
  const { enabled, suppressed, onLongPress, onFireCleanup } = args;
  const timerRef = useRef<number | null>(null);
  const consumedPointerRef = useRef<number | null>(null);
  const lastFiredAtRef = useRef<number>(0);
  const cleanupRef = useRef(onFireCleanup);
  cleanupRef.current = onFireCleanup;
  const callbackRef = useRef(onLongPress);
  callbackRef.current = onLongPress;

  const cancel = (): void => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    if (!enabled || suppressed) cancel();
  }, [enabled, suppressed]);

  useEffect(() => cancel, []);

  return {
    arm: (point: OverlayPointPx, pointerId: number, coarse: boolean): void => {
      cancel();
      consumedPointerRef.current = null;
      if (!callbackRef.current) return;
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        consumedPointerRef.current = pointerId;
        lastFiredAtRef.current = Date.now();
        cleanupRef.current(pointerId);
        callbackRef.current?.(point, coarse);
      }, LONG_PRESS_MS);
    },
    cancel,
    isConsumed: (pointerId: number): boolean => consumedPointerRef.current === pointerId,
    consumeUp: (pointerId: number): boolean => {
      cancel();
      if (consumedPointerRef.current !== pointerId) return false;
      consumedPointerRef.current = null;
      return true;
    },
    shouldSuppressContextMenu: (): boolean =>
      Date.now() - lastFiredAtRef.current <= CONTEXTMENU_SUPPRESS_MS,
  };
}

function handleDoubleClick(
  props: ModelSelectLayerProps,
  event: ReactMouseEvent<HTMLDivElement>,
): void {
  if (!props.onDoubleClick || event.button !== 0) return;
  const rect = event.currentTarget.getBoundingClientRect();
  event.stopPropagation();
  props.onDoubleClick({ x: event.clientX - rect.left, y: event.clientY - rect.top });
}

function finishDragShape(args: {
  readonly props: ModelSelectLayerProps;
  readonly toolKind: SelectToolKind;
  readonly now: OverlayPointPx;
  readonly mode: ModelSelectMode;
  readonly box: ModelSelectBox | null;
  readonly circle: OverlayCirclePx | null;
  readonly lasso: readonly OverlayPointPx[] | null;
  readonly paintStroke: readonly OverlayPointPx[] | null;
}): void {
  const { props, toolKind, now, mode, box, circle, lasso, paintStroke } = args;
  const radiusPx = props.paintRadiusPx ?? 24;
  if (toolKind === 'paint' && paintStroke && props.onPaintStroke) {
    props.onPaintStroke([...paintStroke, now], radiusPx, mode);
    return;
  }
  if (toolKind === 'circle' && circle && props.onCircle) {
    props.onCircle(circle, mode);
    return;
  }
  if (toolKind === 'lasso' && lasso && props.onLasso) {
    props.onLasso([...lasso, now], mode);
    return;
  }
  if (box !== null) {
    props.onBox({ ...box, x2: now.x, y2: now.y }, mode);
    return;
  }
  props.onTap(now, mode);
}

type LayerDragState = {
  readonly props: ModelSelectLayerProps;
  readonly layerRef: { current: HTMLDivElement | null };
  readonly toolKind: SelectToolKind;
  readonly paintRadius: number;
  readonly activePointerIdRef: { current: number | null };
  readonly startRef: { current: OverlayPointPx | null };
  readonly hold: ReturnType<typeof useHoldHover>;
  readonly longPress: ReturnType<typeof useSelectLayerLongPress>;
  readonly start: OverlayPointPx | null;
  readonly box: ModelSelectBox | null;
  readonly circle: OverlayCirclePx | null;
  readonly lasso: readonly OverlayPointPx[] | null;
  readonly paintStroke: readonly OverlayPointPx[] | null;
  readonly setStart: (pt: OverlayPointPx | null) => void;
  readonly setBox: (box: ModelSelectBox | null) => void;
  readonly setCircle: (c: OverlayCirclePx | null) => void;
  readonly setLasso: (
    fn:
      | readonly OverlayPointPx[]
      | null
      | ((p: readonly OverlayPointPx[] | null) => readonly OverlayPointPx[] | null),
  ) => void;
  readonly setPaintStroke: (
    fn:
      | readonly OverlayPointPx[]
      | null
      | ((p: readonly OverlayPointPx[] | null) => readonly OverlayPointPx[] | null),
  ) => void;
  readonly setHoverBrush: (c: OverlayCirclePx | null) => void;
  readonly clearDrag: () => void;
};

function buildMoveHandler(s: LayerDragState) {
  const { props, toolKind, paintRadius, activePointerIdRef, startRef, hold, longPress } = s;
  return (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (longPress.isConsumed(event.pointerId)) return;
    const now = localPoint(event);
    const start = startRef.current;
    if (toolKind === 'paint' && start === null) {
      s.setHoverBrush({ centerX: now.x, centerY: now.y, radiusPx: paintRadius });
    }
    if (start === null || activePointerIdRef.current !== event.pointerId) {
      if (start === null && (event.buttons & 4) === 0 && props.isTouch?.() !== true) {
        props.onHover?.(now, 'pointer');
      }
      return;
    }
    if (toolKind === 'paint') {
      longPress.cancel();
      hold.end();
      s.setHoverBrush({ centerX: now.x, centerY: now.y, radiusPx: paintRadius });
      s.setPaintStroke((prev) => [...(prev ?? [start]), now]);
      event.stopPropagation();
      event.preventDefault();
      return;
    }
    const dragging =
      s.box !== null || s.circle !== null || (s.lasso !== null && s.lasso.length > 1);
    if (Math.hypot(now.x - start.x, now.y - start.y) < HOLD_SLOP_PX && !dragging) {
      hold.hold(now);
      return;
    }
    longPress.cancel();
    hold.end();
    event.stopPropagation();
    event.preventDefault();
    if (toolKind === 'circle') {
      s.setCircle({
        centerX: start.x,
        centerY: start.y,
        radiusPx: Math.hypot(now.x - start.x, now.y - start.y),
      });
    } else if (toolKind === 'lasso') {
      s.setLasso((prev) => [...(prev ?? [start]), now]);
    } else {
      s.setBox({ x1: start.x, y1: start.y, x2: now.x, y2: now.y });
    }
  };
}

function buildLayerHandlers(s: LayerDragState) {
  const { props, toolKind, paintRadius, activePointerIdRef, startRef, hold, longPress, clearDrag } =
    s;
  return {
    onPointerDown: (event: ReactPointerEvent<HTMLDivElement>): void => {
      if (event.button !== 0 || props.suppressed) return;
      if (activePointerIdRef.current !== null && activePointerIdRef.current !== event.pointerId) {
        releaseCaptureSafely(s.layerRef.current, activePointerIdRef.current);
        hold.end();
        longPress.cancel();
        clearDrag();
        return;
      }
      const point = localPoint(event);
      activePointerIdRef.current = event.pointerId;
      startRef.current = point;
      s.setStart(point);
      s.setBox(null);
      s.setCircle(null);
      s.setLasso(toolKind === 'lasso' ? [point] : null);
      if (toolKind === 'paint') {
        s.setPaintStroke([point]);
        s.setHoverBrush({ centerX: point.x, centerY: point.y, radiusPx: paintRadius });
      } else {
        s.setPaintStroke(null);
      }
      hold.begin(point);
      if (toolKind === 'click' && props.onLongPress) {
        longPress.arm(point, event.pointerId, props.isTouch?.() === true);
      } else {
        longPress.cancel();
      }
      event.currentTarget.setPointerCapture(event.pointerId);
      event.stopPropagation();
    },
    onPointerMove: buildMoveHandler(s),
    onPointerUp: (event: ReactPointerEvent<HTMLDivElement>): void => {
      if (longPress.consumeUp(event.pointerId)) {
        hold.end();
        clearDrag();
        return;
      }
      if (startRef.current === null || activePointerIdRef.current !== event.pointerId) return;
      const now = localPoint(event);
      const mode = selectMode(event, props.multi, props.selectModifierOp);
      finishDragShape({
        props,
        toolKind,
        now,
        mode,
        box: s.box,
        circle: s.circle,
        lasso: s.lasso,
        paintStroke: s.paintStroke,
      });
      hold.end();
      clearDrag();
    },
  };
}

function useResetDragWhenDisabled(
  enabled: boolean,
  suppressed: boolean | undefined,
  resetAll: () => void,
): void {
  const resetRef = useRef(resetAll);
  resetRef.current = resetAll;
  useEffect(() => {
    if (!enabled || suppressed) resetRef.current();
  }, [enabled, suppressed]);
}

function releaseCaptureSafely(el: HTMLDivElement | null, pointerId: number): void {
  try {
    if (el?.hasPointerCapture(pointerId)) {
      el.releasePointerCapture(pointerId);
    }
  } catch {
    // Ignore release errors when synthetic pointers lack capture.
  }
}

function useSelectLayerDragState(props: ModelSelectLayerProps) {
  const [start, setStart] = useState<OverlayPointPx | null>(null);
  const [box, setBox] = useState<ModelSelectBox | null>(null);
  const [circle, setCircle] = useState<OverlayCirclePx | null>(null);
  const [lasso, setLasso] = useState<readonly OverlayPointPx[] | null>(null);
  const [paintStroke, setPaintStroke] = useState<readonly OverlayPointPx[] | null>(null);
  const [hoverBrush, setHoverBrush] = useState<OverlayCirclePx | null>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const startRef = useRef<OverlayPointPx | null>(null);
  const hold = useHoldHover(props);
  const toolKind = props.selectToolKind ?? 'click';
  const paintRadius = props.paintRadiusPx ?? 24;

  const clearDrag = (): void => {
    activePointerIdRef.current = null;
    startRef.current = null;
    setStart(null);
    setBox(null);
    setCircle(null);
    setLasso(null);
    setPaintStroke(null);
  };

  const longPress = useSelectLayerLongPress({
    enabled: props.enabled,
    suppressed: props.suppressed,
    onLongPress: props.onLongPress,
    onFireCleanup: (pointerId) => {
      hold.end();
      clearDrag();
      releaseCaptureSafely(layerRef.current, pointerId);
    },
  });

  useEscapeClearsDrag(start !== null, () => {
    longPress.cancel();
    clearDrag();
  });
  useResetDragWhenDisabled(props.enabled, props.suppressed, () => {
    longPress.cancel();
    clearDrag();
    setHoverBrush(null);
  });

  const handlers = buildLayerHandlers({
    props,
    layerRef,
    toolKind,
    paintRadius,
    activePointerIdRef,
    startRef,
    hold,
    longPress,
    start,
    box,
    circle,
    lasso,
    paintStroke,
    setStart,
    setBox,
    setCircle,
    setLasso,
    setPaintStroke,
    setHoverBrush,
    clearDrag,
  });

  return {
    layerRef,
    toolKind,
    box,
    circle,
    lasso,
    hoverBrush,
    setHoverBrush,
    activePointerIdRef,
    hold,
    longPress,
    clearDrag,
    handlers,
  };
}

/** Full-canvas pointer layer for model tap, box, circle, lasso, and paint select. */
export function ModelSelectLayer(props: ModelSelectLayerProps): ReactElement | null {
  const s = useSelectLayerDragState(props);
  if (!props.enabled) return null;

  return (
    <div
      ref={s.layerRef}
      className="model-select-layer"
      data-testid="model-select-layer"
      data-select-tool={s.toolKind}
      onPointerDown={s.handlers.onPointerDown}
      onPointerMove={s.handlers.onPointerMove}
      onPointerUp={s.handlers.onPointerUp}
      onPointerLeave={() => {
        s.setHoverBrush(null);
        props.onHoverEnd?.();
      }}
      onPointerCancel={(event) => {
        if (s.activePointerIdRef.current === event.pointerId) {
          s.longPress.cancel();
          s.hold.end();
          s.clearDrag();
        }
      }}
      onContextMenu={(event) => {
        if (s.longPress.shouldSuppressContextMenu()) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onDoubleClick={(event) => {
        handleDoubleClick(props, event);
      }}
    >
      <SelectShapesOverlay
        box={s.box}
        circle={s.circle}
        lasso={s.lasso}
        paintBrush={s.toolKind === 'paint' ? s.hoverBrush : null}
      />
    </div>
  );
}
