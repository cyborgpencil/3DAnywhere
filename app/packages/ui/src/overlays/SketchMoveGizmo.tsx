import { useEffect, useRef, useState, type ReactElement } from 'react';
import { acquireGizmoCameraLock, type CameraState, type Point2D, type Vec2Mm } from '@3da/core';
import { DEFAULT_BASE_PX_PER_MM, sketchToScreen, type ViewportRect } from '@3da/ui';

export type SketchMoveGizmoProps = {
  readonly open: boolean;
  readonly visible: boolean;
  readonly pivotMm: Vec2Mm;
  readonly deltaMm: Vec2Mm;
  readonly camera: CameraState;
  readonly viewport: ViewportRect;
  readonly pxPerMm?: number | undefined;
  /** Screen position of a sketch point. Face-on sketches keep the built-in projection. */
  readonly toScreen?: ((pt: Vec2Mm) => Point2D) | undefined;
  readonly onDragDelta: (next: { readonly dx: number; readonly dy: number }) => void;
};

type DragAxis = 'x' | 'y' | 'xy';

function GizmoAxisArrow(props: {
  readonly axis: 'x' | 'y';
  readonly testId: string;
  readonly cursor: string;
  readonly color: string;
  readonly start: Point2D;
  readonly end: Point2D;
  readonly tipPoints: string;
  readonly startDrag: (axis: DragAxis, e: React.PointerEvent<SVGElement>) => void;
  readonly moveDrag: (e: React.PointerEvent<SVGElement>) => void;
  readonly endDrag: (e: React.PointerEvent<SVGElement>) => void;
}): ReactElement {
  return (
    <g
      data-testid={props.testId}
      data-gizmo-handle="true"
      style={{ pointerEvents: 'auto', cursor: props.cursor, touchAction: 'none' }}
      onPointerDown={(e) => {
        props.startDrag(props.axis, e);
      }}
      onPointerMove={props.moveDrag}
      onPointerUp={props.endDrag}
      onPointerCancel={props.endDrag}
      onLostPointerCapture={props.endDrag}
    >
      <line
        x1={props.start.x}
        y1={props.start.y}
        x2={props.end.x}
        y2={props.end.y}
        stroke="transparent"
        strokeWidth={14}
      />
      <line
        x1={props.start.x}
        y1={props.start.y}
        x2={props.end.x}
        y2={props.end.y}
        stroke={props.color}
        strokeWidth={3}
      />
      <polygon points={props.tipPoints} fill={props.color} />
    </g>
  );
}

function SketchGizmoSvg(props: {
  readonly viewport: ViewportRect;
  readonly centerPx: Point2D;
  readonly startDrag: (axis: DragAxis, e: React.PointerEvent<SVGElement>) => void;
  readonly moveDrag: (e: React.PointerEvent<SVGElement>) => void;
  readonly endDrag: (e: React.PointerEvent<SVGElement>) => void;
}): ReactElement {
  const { centerPx, startDrag, moveDrag, endDrag } = props;
  const armPx = 56;
  const xEndPx = { x: centerPx.x + armPx, y: centerPx.y };
  const yEndPx = { x: centerPx.x, y: centerPx.y - armPx };
  return (
    <svg
      width={props.viewport.width}
      height={props.viewport.height}
      style={{ position: 'absolute', inset: 0, overflow: 'visible', pointerEvents: 'none' }}
    >
      <GizmoAxisArrow
        axis="x"
        testId="move-gizmo-axis-x"
        cursor="ew-resize"
        color="#e05555"
        start={centerPx}
        end={xEndPx}
        tipPoints={`${String(xEndPx.x + 10)},${String(xEndPx.y)} ${String(xEndPx.x - 2)},${String(xEndPx.y - 5)} ${String(xEndPx.x - 2)},${String(xEndPx.y + 5)}`}
        startDrag={startDrag}
        moveDrag={moveDrag}
        endDrag={endDrag}
      />
      <GizmoAxisArrow
        axis="y"
        testId="move-gizmo-axis-y"
        cursor="ns-resize"
        color="#4cd964"
        start={centerPx}
        end={yEndPx}
        tipPoints={`${String(yEndPx.x)},${String(yEndPx.y - 10)} ${String(yEndPx.x - 5)},${String(yEndPx.y + 2)} ${String(yEndPx.x + 5)},${String(yEndPx.y + 2)}`}
        startDrag={startDrag}
        moveDrag={moveDrag}
        endDrag={endDrag}
      />
      <circle
        data-testid="move-gizmo-origin"
        data-gizmo-handle="true"
        cx={centerPx.x}
        cy={centerPx.y}
        r={8}
        fill="#1fd1c1"
        fillOpacity={0.35}
        stroke="#1fd1c1"
        strokeWidth={2}
        style={{ pointerEvents: 'auto', cursor: 'move', touchAction: 'none' }}
        onPointerDown={(e) => {
          startDrag('xy', e);
        }}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
      />
    </svg>
  );
}

type DragSession = {
  readonly pointerId: number;
  readonly axis: DragAxis;
  readonly startClientX: number;
  readonly startClientY: number;
  readonly baseDx: number;
  readonly baseDy: number;
};

function computeNextDelta(
  st: DragSession,
  clientX: number,
  clientY: number,
  scalePxPerMm: number,
  ySign: number,
): { readonly dx: number; readonly dy: number } {
  const dxMm = (clientX - st.startClientX) / scalePxPerMm;
  const dyMm = (ySign * (clientY - st.startClientY)) / scalePxPerMm;
  const nextDx = st.axis === 'y' ? st.baseDx : st.baseDx + dxMm;
  const nextDy = st.axis === 'x' ? st.baseDy : st.baseDy + dyMm;
  return { dx: Math.round(nextDx * 100) / 100, dy: Math.round(nextDy * 100) / 100 };
}

function dragScale(props: SketchMoveGizmoProps, moved: Vec2Mm): { scale: number; ySign: number } {
  const fallback = (props.pxPerMm ?? DEFAULT_BASE_PX_PER_MM) * props.camera.zoom;
  if (!props.toScreen) return { scale: fallback, ySign: -1 };
  const origin = props.toScreen(moved);
  const alongX = props.toScreen({ x: moved.x + 1, y: moved.y });
  const alongY = props.toScreen({ x: moved.x, y: moved.y + 1 });
  const scale = Math.hypot(alongX.x - origin.x, alongX.y - origin.y);
  const ySign = alongY.y - origin.y <= 0 ? -1 : 1;
  return { scale: scale > 1e-3 ? scale : fallback, ySign };
}

/** Interactive 2D X/Y move gizmo overlay rendered in face-on Sketch mode (spb-06 / spb-inner-02). */
export function SketchMoveGizmo(props: SketchMoveGizmoProps): ReactElement | null {
  const [dragAxis, setDragAxis] = useState<DragAxis | null>(null);
  const lockRef = useRef<(() => void) | null>(null);
  const startRef = useRef<DragSession | null>(null);

  const releaseLock = (): void => {
    const release = lockRef.current;
    lockRef.current = null;
    release?.();
  };

  useEffect(() => {
    if (!props.open || !props.visible) {
      startRef.current = null;
      releaseLock();
    }
    return () => {
      releaseLock();
    };
  }, [props.open, props.visible]);

  if (!props.open || !props.visible) return null;

  const moved = { x: props.pivotMm.x + props.deltaMm.x, y: props.pivotMm.y + props.deltaMm.y };
  const { scale: scalePxPerMm, ySign } = dragScale(props, moved);
  const centerPx = props.toScreen
    ? props.toScreen(moved)
    : sketchToScreen(moved, props.camera, props.viewport, props.pxPerMm ?? DEFAULT_BASE_PX_PER_MM);

  const startDrag = (axis: DragAxis, e: React.PointerEvent<SVGElement>): void => {
    e.stopPropagation();
    e.preventDefault();
    startRef.current = {
      pointerId: e.pointerId,
      axis,
      startClientX: e.clientX,
      startClientY: e.clientY,
      baseDx: props.deltaMm.x,
      baseDy: props.deltaMm.y,
    };
    releaseLock();
    lockRef.current = acquireGizmoCameraLock();
    setDragAxis(axis);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const moveDrag = (e: React.PointerEvent<SVGElement>): void => {
    const st = startRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    e.stopPropagation();
    props.onDragDelta(computeNextDelta(st, e.clientX, e.clientY, scalePxPerMm, ySign));
  };

  const endDrag = (e: React.PointerEvent<SVGElement>): void => {
    const st = startRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    e.stopPropagation();
    startRef.current = null;
    releaseLock();
    setDragAxis(null);
  };

  return (
    <div
      className="move-gizmo-layer"
      data-testid="move-gizmo-layer"
      data-gizmo-mode="sketch-2d"
      data-gizmo-dragging={dragAxis ?? ''}
      style={{ pointerEvents: 'none', zIndex: 10 }}
    >
      <SketchGizmoSvg
        viewport={props.viewport}
        centerPx={centerPx}
        startDrag={startDrag}
        moveDrag={moveDrag}
        endDrag={endDrag}
      />
    </div>
  );
}
