import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
} from 'react';
import { acquireGizmoCameraLock } from '@3da/core';
import './model-chrome.css';

type Pt = { readonly x: number; readonly y: number };

export type ExtrudeDepthHandleProps = {
  /** Screen position of the profile centre (handle base) in viewport CSS px. */
  readonly base: Pt;
  /** Screen position of the grip in viewport CSS px. */
  readonly tip: Pt;
  readonly valueText: string;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly onDragStart: (point: Pt) => void;
  readonly onDragMove: (point: Pt) => void;
  readonly onDragEnd: () => void;
};

function localPoint(event: ReactPointerEvent<SVGElement>): Pt {
  const svg = event.currentTarget.ownerSVGElement ?? event.currentTarget;
  const rect = svg.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function ExtrudeDepthChip(props: { readonly tip: Pt; readonly valueText: string }): ReactElement {
  return (
    <g
      data-testid="extrude-depth-chip"
      transform={`translate(${String(props.tip.x + 16)},${String(props.tip.y - 22)})`}
    >
      <rect width={78} height={22} rx={6} fill="#14181b" stroke="#3a4249" />
      <text x={39} y={15} textAnchor="middle" fill="#e8edf0" fontSize={11.5} fontWeight={600}>
        {props.valueText}
      </text>
    </g>
  );
}

function tryCapture(el: SVGCircleElement, pointerId: number): void {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // Synthetic events may disallow pointer capture.
  }
}

/** On-canvas Extrude depth handle: drag the grip along the sketch normal to preview a depth live. */
export function ExtrudeDepthHandle(props: ExtrudeDepthHandleProps): ReactElement {
  const [dragging, setDragging] = useState(false);
  const draggingRef = useRef(false);
  const lockRef = useRef<(() => void) | null>(null);

  const releaseLock = (): void => {
    const release = lockRef.current;
    lockRef.current = null;
    release?.();
  };

  useEffect(
    () => () => {
      draggingRef.current = false;
      releaseLock();
    },
    [],
  );

  const finishDrag = (event?: ReactPointerEvent<SVGCircleElement>): void => {
    if (!draggingRef.current) return;
    event?.stopPropagation();
    draggingRef.current = false;
    releaseLock();
    setDragging(false);
    props.onDragEnd();
  };

  const color = dragging ? '#ffd166' : '#2ec4c6';
  return (
    <svg
      className="extrude-depth-handle"
      data-testid="extrude-depth-handle"
      data-dragging={dragging ? 'true' : undefined}
      width={props.viewport.width}
      height={props.viewport.height}
      style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none', zIndex: 6 }}
    >
      <line
        x1={props.base.x}
        y1={props.base.y}
        x2={props.tip.x}
        y2={props.tip.y}
        stroke={color}
        strokeWidth={2.5}
        strokeDasharray={dragging ? undefined : '5 3'}
      />
      <circle
        data-testid="extrude-depth-grip"
        data-gizmo-handle="true"
        cx={props.tip.x}
        cy={props.tip.y}
        r={dragging ? 9 : 7}
        fill={color}
        stroke="#0d1f20"
        strokeWidth={2}
        style={{ pointerEvents: 'auto', cursor: 'grab', touchAction: 'none' }}
        onPointerDown={(event) => {
          event.stopPropagation();
          event.preventDefault();
          tryCapture(event.currentTarget, event.pointerId);
          draggingRef.current = true;
          releaseLock();
          lockRef.current = acquireGizmoCameraLock();
          setDragging(true);
          props.onDragStart(localPoint(event));
        }}
        onPointerMove={(event) => {
          if (!draggingRef.current) return;
          event.stopPropagation();
          props.onDragMove(localPoint(event));
        }}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onLostPointerCapture={finishDrag}
      >
        <title>Drag to set the depth</title>
      </circle>
      {dragging ? <ExtrudeDepthChip tip={props.tip} valueText={props.valueText} /> : null}
    </svg>
  );
}
