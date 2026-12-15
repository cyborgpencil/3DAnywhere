import { useEffect, useRef, useState, type ReactElement, type Ref } from 'react';
import {
  acquireGizmoCameraLock,
  isFeatureEnabled,
  type CameraState,
  type ImperativeCameraHost,
  type Point2D,
  type Vec2Mm,
} from '@3da/core';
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
  /** Imperative P3-A camera host & projector bypassing React re-renders during orbit/pan/zoom. */
  readonly imperativeCamera?: ImperativeCameraHost | undefined;
  readonly projectWithCamera?: ((pt: Vec2Mm, camera: CameraState) => Point2D) | undefined;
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
  readonly groupRef?: Ref<SVGGElement>;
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
      <g ref={props.groupRef}>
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
      </g>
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

function projectSketchGizmoPoint(
  props: SketchMoveGizmoProps,
  pt: Vec2Mm,
  camera: CameraState,
): Point2D {
  if (props.projectWithCamera) return props.projectWithCamera(pt, camera);
  if (props.toScreen && camera === props.camera) return props.toScreen(pt);
  return sketchToScreen(pt, camera, props.viewport, props.pxPerMm ?? DEFAULT_BASE_PX_PER_MM);
}

function dragScale(
  props: SketchMoveGizmoProps,
  moved: Vec2Mm,
  camera: CameraState,
): { scale: number; ySign: number } {
  const fallback = (props.pxPerMm ?? DEFAULT_BASE_PX_PER_MM) * camera.zoom;
  if (!props.toScreen && !props.projectWithCamera) return { scale: fallback, ySign: -1 };
  const origin = projectSketchGizmoPoint(props, moved, camera);
  const alongX = projectSketchGizmoPoint(props, { x: moved.x + 1, y: moved.y }, camera);
  const alongY = projectSketchGizmoPoint(props, { x: moved.x, y: moved.y + 1 }, camera);
  const scale = Math.hypot(alongX.x - origin.x, alongX.y - origin.y);
  const ySign = alongY.y - origin.y <= 0 ? -1 : 1;
  return { scale: scale > 1e-3 ? scale : fallback, ySign };
}

function useImperativeSketchGizmoTransform(args: {
  readonly open: boolean;
  readonly visible: boolean;
  readonly imperativeCamera: ImperativeCameraHost | undefined;
  readonly groupRef: Ref<SVGGElement>;
  readonly propsRef: { current: SketchMoveGizmoProps };
  readonly baseCenterRef: { current: Point2D };
  readonly depsKey: readonly unknown[];
}): void {
  const { open, visible, imperativeCamera, groupRef, propsRef, baseCenterRef, depsKey } = args;
  useEffect(() => {
    const el = typeof groupRef === 'object' && groupRef ? groupRef.current : null;
    if (el) el.removeAttribute('transform');
    if (!open || !visible || !imperativeCamera || !isFeatureEnabled('imperativeCameraOverlays')) {
      return undefined;
    }
    const sync = (cam: CameraState): void => {
      const g = typeof groupRef === 'object' && groupRef ? groupRef.current : null;
      if (!g) return;
      const cur = propsRef.current;
      const m = { x: cur.pivotMm.x + cur.deltaMm.x, y: cur.pivotMm.y + cur.deltaMm.y };
      const nextPx = projectSketchGizmoPoint(cur, m, cam);
      const dx = nextPx.x - baseCenterRef.current.x;
      const dy = nextPx.y - baseCenterRef.current.y;
      g.setAttribute('transform', `translate(${dx.toFixed(2)} ${dy.toFixed(2)})`);
    };
    sync(imperativeCamera.getCamera());
    return imperativeCamera.subscribeFrame(sync, 'overlay');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, depsKey);
}

function useReleaseLockOnHide(
  open: boolean,
  visible: boolean,
  lockRef: { current: (() => void) | null },
  startRef: { current: DragSession | null },
): () => void {
  const releaseLock = (): void => {
    const release = lockRef.current;
    lockRef.current = null;
    release?.();
  };
  useEffect(() => {
    if (!open || !visible) {
      startRef.current = null;
      releaseLock();
    }
    return releaseLock;
  });
  return releaseLock;
}

function buildSketchGizmoDragHandlers(args: {
  readonly props: SketchMoveGizmoProps;
  readonly moved: { readonly x: number; readonly y: number };
  readonly startRef: { current: DragSession | null };
  readonly lockRef: { current: (() => void) | null };
  readonly releaseLock: () => void;
  readonly setDragAxis: (axis: DragAxis | null) => void;
}) {
  const { props, moved, startRef, lockRef, releaseLock, setDragAxis } = args;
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
    const liveCam =
      props.imperativeCamera && isFeatureEnabled('imperativeCameraOverlays')
        ? props.imperativeCamera.getCamera()
        : props.camera;
    const { scale: scalePxPerMm, ySign } = dragScale(props, moved, liveCam);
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
  return { startDrag, moveDrag, endDrag };
}

/** Interactive 2D X/Y move gizmo overlay rendered in face-on Sketch mode (spb-06 / spb-inner-02). */
export function SketchMoveGizmo(props: SketchMoveGizmoProps): ReactElement | null {
  const [dragAxis, setDragAxis] = useState<DragAxis | null>(null);
  const lockRef = useRef<(() => void) | null>(null);
  const startRef = useRef<DragSession | null>(null);
  const groupRef = useRef<SVGGElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const releaseLock = useReleaseLockOnHide(props.open, props.visible, lockRef, startRef);

  const moved = { x: props.pivotMm.x + props.deltaMm.x, y: props.pivotMm.y + props.deltaMm.y };
  const activeCamera =
    props.imperativeCamera && isFeatureEnabled('imperativeCameraOverlays')
      ? props.imperativeCamera.getCamera()
      : props.camera;
  const centerPx = projectSketchGizmoPoint(props, moved, activeCamera);
  const baseCenterRef = useRef(centerPx);
  baseCenterRef.current = centerPx;

  useImperativeSketchGizmoTransform({
    open: props.open,
    visible: props.visible,
    imperativeCamera: props.imperativeCamera,
    groupRef,
    propsRef,
    baseCenterRef,
    depsKey: [
      props.open,
      props.visible,
      props.imperativeCamera,
      props.pivotMm,
      props.deltaMm,
      props.viewport,
    ],
  });

  if (!props.open || !props.visible) return null;

  const { startDrag, moveDrag, endDrag } = buildSketchGizmoDragHandlers({
    props,
    moved,
    startRef,
    lockRef,
    releaseLock,
    setDragAxis,
  });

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
        groupRef={groupRef}
        startDrag={startDrag}
        moveDrag={moveDrag}
        endDrag={endDrag}
      />
    </div>
  );
}
