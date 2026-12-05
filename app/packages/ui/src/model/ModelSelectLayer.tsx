import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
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
  readonly onHover?: ((point: { x: number; y: number }) => void) | undefined;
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

/** Full-canvas pointer layer for model tap and box-select (used when no sketch is open). */
export function ModelSelectLayer(props: ModelSelectLayerProps): ReactElement | null {
  const [start, setStart] = useState<{ x: number; y: number } | null>(null);
  const [box, setBox] = useState<ModelSelectBox | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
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
        event.currentTarget.setPointerCapture(event.pointerId);
        event.stopPropagation();
      }}
      onPointerMove={(event) => {
        if (start === null || activePointerIdRef.current !== event.pointerId) {
          if (start === null) props.onHover?.(localPoint(event));
          return;
        }
        const now = localPoint(event);
        if (Math.hypot(now.x - start.x, now.y - start.y) < 8 && box === null) return;
        event.stopPropagation();
        event.preventDefault();
        setBox({ x1: start.x, y1: start.y, x2: now.x, y2: now.y });
      }}
      onPointerLeave={() => {
        props.onHoverEnd?.();
      }}
      onPointerCancel={(event) => {
        if (activePointerIdRef.current === event.pointerId) clearDrag();
      }}
      onPointerUp={(event) => {
        if (start === null || activePointerIdRef.current !== event.pointerId) return;
        const now = localPoint(event);
        const mode = selectMode(event, props.multi);
        if (box !== null) props.onBox({ ...box, x2: now.x, y2: now.y }, mode);
        else props.onTap(now, mode);
        clearDrag();
      }}
      onDoubleClick={(event) => {
        if (!props.onDoubleClick || event.button !== 0) {
          return;
        }
        const rect = event.currentTarget.getBoundingClientRect();
        event.stopPropagation();
        props.onDoubleClick({ x: event.clientX - rect.left, y: event.clientY - rect.top });
      }}
    >
      {box !== null ? <ModelSelectBoxView box={box} /> : null}
    </div>
  );
}
