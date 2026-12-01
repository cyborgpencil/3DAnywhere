import {
  useEffect,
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

export type ModelSelectLayerProps = {
  readonly enabled: boolean;
  readonly onTap: (point: { x: number; y: number }, additive: boolean) => void;
  readonly multi: boolean;
  readonly onBox: (box: ModelSelectBox, additive: boolean) => void;
};

function localPoint(event: ReactPointerEvent<HTMLDivElement>): { x: number; y: number } {
  const rect = event.currentTarget.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

/** Full-canvas pointer layer for model tap and box-select (used when no sketch is open). */
export function ModelSelectLayer(props: ModelSelectLayerProps): ReactElement | null {
  const [start, setStart] = useState<{ x: number; y: number } | null>(null);
  const [box, setBox] = useState<ModelSelectBox | null>(null);

  useEffect(() => {
    if (start === null) return undefined;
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
  }, [start]);

  if (!props.enabled) {
    return null;
  }

  return (
    <div
      className="model-select-layer"
      data-testid="model-select-layer"
      onPointerDown={(event) => {
        if (event.button !== 0) {
          return;
        }
        const point = localPoint(event);
        setStart(point);
        setBox(null);
        event.currentTarget.setPointerCapture(event.pointerId);
        event.stopPropagation();
      }}
      onPointerMove={(event) => {
        if (start === null) {
          return;
        }
        const now = localPoint(event);
        if (Math.hypot(now.x - start.x, now.y - start.y) < 8 && box === null) {
          return;
        }
        event.stopPropagation();
        event.preventDefault();
        setBox({ x1: start.x, y1: start.y, x2: now.x, y2: now.y });
      }}
      onPointerUp={(event) => {
        if (start === null) {
          return;
        }
        const now = localPoint(event);
        const additive = props.multi || event.shiftKey;
        if (box !== null) {
          props.onBox({ ...box, x2: now.x, y2: now.y }, additive);
        } else {
          props.onTap(now, additive);
        }
        setStart(null);
        setBox(null);
      }}
    >
      {box !== null ? (
        <div
          className="model-select-box"
          data-testid="model-select-box"
          style={{
            left: Math.min(box.x1, box.x2),
            top: Math.min(box.y1, box.y2),
            width: Math.abs(box.x2 - box.x1),
            height: Math.abs(box.y2 - box.y1),
          }}
        />
      ) : null}
    </div>
  );
}
