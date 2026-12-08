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
  readonly toolKind: SelectToolKind;
  readonly paintRadius: number;
  readonly activePointerIdRef: { current: number | null };
  readonly hold: ReturnType<typeof useHoldHover>;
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
  const { props, toolKind, paintRadius, activePointerIdRef, hold, start } = s;
  return (event: ReactPointerEvent<HTMLDivElement>): void => {
    const now = localPoint(event);
    if (toolKind === 'paint' && start === null) {
      s.setHoverBrush({ centerX: now.x, centerY: now.y, radiusPx: paintRadius });
    }
    if (start === null || activePointerIdRef.current !== event.pointerId) {
      if (start === null) props.onHover?.(now, 'pointer');
      return;
    }
    if (toolKind === 'paint') {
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
  const { props, toolKind, paintRadius, activePointerIdRef, hold, start, clearDrag } = s;
  return {
    onPointerDown: (event: ReactPointerEvent<HTMLDivElement>): void => {
      if (event.button !== 0 || props.suppressed) return;
      if (activePointerIdRef.current !== null && activePointerIdRef.current !== event.pointerId) {
        clearDrag();
        return;
      }
      const point = localPoint(event);
      activePointerIdRef.current = event.pointerId;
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
      event.currentTarget.setPointerCapture(event.pointerId);
      event.stopPropagation();
    },
    onPointerMove: buildMoveHandler(s),
    onPointerUp: (event: ReactPointerEvent<HTMLDivElement>): void => {
      if (start === null || activePointerIdRef.current !== event.pointerId) return;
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

/** Full-canvas pointer layer for model tap, box, circle, lasso, and paint select. */
export function ModelSelectLayer(props: ModelSelectLayerProps): ReactElement | null {
  const [start, setStart] = useState<OverlayPointPx | null>(null);
  const [box, setBox] = useState<ModelSelectBox | null>(null);
  const [circle, setCircle] = useState<OverlayCirclePx | null>(null);
  const [lasso, setLasso] = useState<readonly OverlayPointPx[] | null>(null);
  const [paintStroke, setPaintStroke] = useState<readonly OverlayPointPx[] | null>(null);
  const [hoverBrush, setHoverBrush] = useState<OverlayCirclePx | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const hold = useHoldHover(props);
  const toolKind = props.selectToolKind ?? 'click';
  const paintRadius = props.paintRadiusPx ?? 24;

  const clearDrag = (): void => {
    activePointerIdRef.current = null;
    setStart(null);
    setBox(null);
    setCircle(null);
    setLasso(null);
    setPaintStroke(null);
  };

  useEscapeClearsDrag(start !== null, clearDrag);
  useResetDragWhenDisabled(props.enabled, props.suppressed, () => {
    clearDrag();
    setHoverBrush(null);
  });
  if (!props.enabled) return null;

  const handlers = buildLayerHandlers({
    props,
    toolKind,
    paintRadius,
    activePointerIdRef,
    hold,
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

  return (
    <div
      className="model-select-layer"
      data-testid="model-select-layer"
      data-select-tool={toolKind}
      onPointerDown={handlers.onPointerDown}
      onPointerMove={handlers.onPointerMove}
      onPointerUp={handlers.onPointerUp}
      onPointerLeave={() => {
        setHoverBrush(null);
        props.onHoverEnd?.();
      }}
      onPointerCancel={(event) => {
        if (activePointerIdRef.current === event.pointerId) {
          hold.end();
          clearDrag();
        }
      }}
      onDoubleClick={(event) => {
        handleDoubleClick(props, event);
      }}
    >
      <SelectShapesOverlay
        box={box}
        circle={circle}
        lasso={lasso}
        paintBrush={toolKind === 'paint' ? hoverBrush : null}
      />
    </div>
  );
}
