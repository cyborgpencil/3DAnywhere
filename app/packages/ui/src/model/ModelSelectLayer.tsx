import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import './model-chrome.css';

export type ModelSelectBox = {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
};

export type ModelSelectMode = 'replace' | 'add' | 'toggle';

export type ModelSelectLayerProps = {
  readonly enabled: boolean;
  readonly suppressed?: boolean | undefined;
  readonly onTap: (point: { x: number; y: number }, mode: ModelSelectMode) => void;
  readonly multi: boolean;
  readonly onBox: (box: ModelSelectBox, mode: ModelSelectMode) => void;
  readonly onDoubleClick?: ((point: { x: number; y: number }) => void) | undefined;
  /**
   * Pointer over the canvas. `source` is `touch` while a finger is held on the canvas (touch
   * hover): the element under the finger lights until it moves off or lifts.
   */
  readonly onHover?:
    ((point: { x: number; y: number }, source?: 'pointer' | 'touch') => void) | undefined;
  /** True while the last input came from a finger (touch hover under a held finger). */
  readonly isTouch?: (() => boolean) | undefined;
  readonly onHoverEnd?: (() => void) | undefined;
};

function useEscapeClearsBox(
  armed: boolean,
  setStart: (value: null) => void,
  setBox: (value: null) => void,
): void {
  useEffect(() => {
    if (!armed) return undefined;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setStart(null);
      setBox(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [armed, setStart, setBox]);
}

function selectMode(
  event: { readonly shiftKey: boolean; readonly ctrlKey: boolean; readonly metaKey: boolean },
  multi: boolean,
): ModelSelectMode {
  if (event.ctrlKey || event.metaKey) return 'toggle';
  if (event.shiftKey || multi) return 'add';
  return 'replace';
}

function localPoint(event: ReactPointerEvent<HTMLDivElement>): { x: number; y: number } {
  const rect = event.currentTarget.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

/**
 * Touch hover: while a finger is held on the canvas (and has not moved past the slop) the
 * element under it lights, as it does under a mouse or stylus; lifting picks it, moving off
 * turns the hold into a box drag.
 */
function useHoldHover(props: ModelSelectLayerProps) {
  const held = useRef(false);
  return {
    begin: (point: { x: number; y: number }): void => {
      held.current = props.isTouch?.() === true;
      if (held.current) props.onHover?.(point, 'touch');
    },
    hold: (point: { x: number; y: number }): void => {
      if (held.current) props.onHover?.(point, 'touch');
    },
    end: (): void => {
      if (!held.current) return;
      held.current = false;
      props.onHoverEnd?.();
    },
  };
}

/** Movement (px) a held finger may drift before the hold becomes a box drag. */
const HOLD_SLOP_PX = 8;

function ModelSelectBoxView({ box }: { readonly box: ModelSelectBox }): ReactElement {
  return (
    <div
      className={`model-select-box${box.x2 < box.x1 ? ' model-select-box--crossing' : ''}`}
      data-testid="model-select-box"
      data-mode={box.x2 < box.x1 ? 'crossing' : 'inside'}
      style={{
        left: Math.min(box.x1, box.x2),
        top: Math.min(box.y1, box.y2),
        width: Math.abs(box.x2 - box.x1),
        height: Math.abs(box.y2 - box.y1),
      }}
    />
  );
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

/** Full-canvas pointer layer for model tap and box-select (used when no sketch is open). */
export function ModelSelectLayer(props: ModelSelectLayerProps): ReactElement | null {
  const [start, setStart] = useState<{ x: number; y: number } | null>(null);
  const [box, setBox] = useState<ModelSelectBox | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const hold = useHoldHover(props);
  useEscapeClearsBox(start !== null, setStart, setBox);

  useEffect(() => {
    if (!props.enabled || props.suppressed) {
      activePointerIdRef.current = null;
      setStart(null);
      setBox(null);
    }
  }, [props.enabled, props.suppressed]);

  if (!props.enabled) {
    return null;
  }

  const clearDrag = (): void => {
    activePointerIdRef.current = null;
    setStart(null);
    setBox(null);
  };

  return (
    <div
      className="model-select-layer"
      data-testid="model-select-layer"
      onPointerDown={(event) => {
        if (event.button !== 0 || props.suppressed) return;
        if (activePointerIdRef.current !== null && activePointerIdRef.current !== event.pointerId) {
          clearDrag();
          return;
        }
        const point = localPoint(event);
        activePointerIdRef.current = event.pointerId;
        setStart(point);
        setBox(null);
        // Touch has no hover: a finger held on the canvas lights what a lift would pick.
        hold.begin(point);
        event.currentTarget.setPointerCapture(event.pointerId);
        event.stopPropagation();
      }}
      onPointerMove={(event) => {
        if (start === null || activePointerIdRef.current !== event.pointerId) {
          if (start === null) props.onHover?.(localPoint(event), 'pointer');
          return;
        }
        const now = localPoint(event);
        if (Math.hypot(now.x - start.x, now.y - start.y) < HOLD_SLOP_PX && box === null) {
          hold.hold(now);
          return;
        }
        hold.end();
        event.stopPropagation();
        event.preventDefault();
        setBox({ x1: start.x, y1: start.y, x2: now.x, y2: now.y });
      }}
      onPointerLeave={() => {
        props.onHoverEnd?.();
      }}
      onPointerCancel={(event) => {
        if (activePointerIdRef.current === event.pointerId) {
          hold.end();
          clearDrag();
        }
      }}
      onPointerUp={(event) => {
        if (start === null || activePointerIdRef.current !== event.pointerId) return;
        const now = localPoint(event);
        const mode = selectMode(event, props.multi);
        if (box !== null) props.onBox({ ...box, x2: now.x, y2: now.y }, mode);
        else props.onTap(now, mode);
        hold.end();
        clearDrag();
      }}
      onDoubleClick={(event) => {
        handleDoubleClick(props, event);
      }}
    >
      {box !== null ? <ModelSelectBoxView box={box} /> : null}
    </div>
  );
}
