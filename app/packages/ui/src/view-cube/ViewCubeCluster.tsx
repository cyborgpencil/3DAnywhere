import { useRef, type PointerEvent, type ReactElement } from 'react';
import './viewcube.css';
import { getViewCubeLayout, px } from './viewCubeLayout';

export type ViewCubeFace = 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right';
export type ViewCubeClusterProps = {
  readonly viewport: { readonly width: number; readonly height: number };
  readonly onFacePick: (face: ViewCubeFace, u: number, v: number) => void;
  readonly onIsoCorner: () => void;
  readonly onOrbitDrag: (delta: { readonly x: number; readonly y: number }) => void;
};

const FACES: readonly { id: ViewCubeFace; label: string }[] = [
  { id: 'front', label: 'FRONT' },
  { id: 'back', label: 'BACK' },
  { id: 'right', label: 'RIGHT' },
  { id: 'left', label: 'LEFT' },
  { id: 'top', label: 'TOP' },
  { id: 'bottom', label: 'BOTTOM' },
];

function faceUv(event: { currentTarget: HTMLElement; clientX: number; clientY: number }): {
  u: number;
  v: number;
} {
  const rect = event.currentTarget.getBoundingClientRect();
  const u = rect.width <= 0 ? 0.5 : (event.clientX - rect.left) / rect.width;
  const v = rect.height <= 0 ? 0.5 : 1 - (event.clientY - rect.top) / rect.height;
  return { u: Math.min(1, Math.max(0, u)), v: Math.min(1, Math.max(0, v)) };
}

const FACE_TEST_ID_PREFIX = 'view-cube-face-';

function applyCubeTap(
  down: { readonly x: number; readonly y: number; readonly target: EventTarget | null },
  onFacePick: ViewCubeClusterProps['onFacePick'],
  onIsoCorner: () => void,
): boolean {
  if (!(down.target instanceof Element)) {
    return false;
  }
  if (down.target.closest('[data-testid="view-cube-corner-iso-ne"]')) {
    onIsoCorner();
    return true;
  }
  const faceBtn = down.target.closest(`[data-testid^="${FACE_TEST_ID_PREFIX}"]`);
  if (!(faceBtn instanceof HTMLElement)) {
    return false;
  }
  const testId = faceBtn.getAttribute('data-testid') ?? '';
  const face = testId.slice(FACE_TEST_ID_PREFIX.length) as ViewCubeFace;
  if (!FACES.some((item) => item.id === face)) {
    return false;
  }
  const uv = faceUv({ currentTarget: faceBtn, clientX: down.x, clientY: down.y });
  onFacePick(face, uv.u, uv.v);
  return true;
}

function CubeWidget(props: {
  readonly cubeX: number;
  readonly cubeY: number;
  readonly onFacePick: ViewCubeClusterProps['onFacePick'];
  readonly onIsoCorner: () => void;
  readonly onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
  readonly onPointerMove: (event: PointerEvent<HTMLDivElement>) => void;
  readonly onPointerUp: (event: PointerEvent<HTMLDivElement>) => void;
}): ReactElement {
  return (
    <div
      className="vcube"
      style={{ left: px(props.cubeX), top: px(props.cubeY) }}
      data-testid="view-cube"
      onPointerDown={props.onPointerDown}
      onPointerMove={props.onPointerMove}
      onPointerUp={props.onPointerUp}
      onPointerCancel={props.onPointerUp}
    >
      <div className="vcube__rig">
        {FACES.map((face) => (
          <button
            key={face.id}
            type="button"
            className={`vcube__face vcube__face--${face.id}`}
            data-testid={`view-cube-face-${face.id}`}
            aria-label={`${face.label} view`}
            onClick={(event) => {
              const uv = faceUv(event);
              props.onFacePick(face.id, uv.u, uv.v);
            }}
          >
            {face.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="vcube__iso"
        style={{ left: '36px', top: '4px' }}
        aria-label="Iso view"
        title="Iso view"
        data-testid="view-cube-corner-iso-ne"
        onClick={(event) => {
          event.stopPropagation();
          props.onIsoCorner();
        }}
      />
    </div>
  );
}

/** View cube for named-view snaps and drag-to-orbit. View tools live on the top rail. */
export function ViewCubeCluster(props: ViewCubeClusterProps): ReactElement {
  const { cubeX, cubeY } = getViewCubeLayout(props.viewport);
  const lastRef = useRef<{ x: number; y: number } | null>(null);
  const originRef = useRef<{ x: number; y: number } | null>(null);
  const downRef = useRef<{ x: number; y: number; target: EventTarget | null } | null>(null);
  const draggedRef = useRef(false);
  const pickedRef = useRef(false);

  const onCubePointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const pt = { x: event.clientX, y: event.clientY };
    lastRef.current = pt;
    originRef.current = pt;
    downRef.current = { ...pt, target: event.target };
    draggedRef.current = false;
    pickedRef.current = false;
  };
  const onCubePointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const last = lastRef.current;
    const origin = originRef.current;
    if (last === null || origin === null) return;
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    lastRef.current = { x: event.clientX, y: event.clientY };
    const travel = Math.hypot(event.clientX - origin.x, event.clientY - origin.y);
    if (!draggedRef.current && travel < 6) {
      return;
    }
    draggedRef.current = true;
    if (dx !== 0 || dy !== 0) {
      props.onOrbitDrag({ x: dx, y: dy });
    }
  };
  const onCubePointerUp = (): void => {
    const down = downRef.current;
    lastRef.current = null;
    originRef.current = null;
    downRef.current = null;
    if (draggedRef.current || down === null) {
      return;
    }
    pickedRef.current = applyCubeTap(down, props.onFacePick, props.onIsoCorner);
  };
  const onFacePick: ViewCubeClusterProps['onFacePick'] = (face, u, v) => {
    if (draggedRef.current || pickedRef.current) {
      return;
    }
    props.onFacePick(face, u, v);
  };
  const onIsoCorner = (): void => {
    if (draggedRef.current || pickedRef.current) {
      return;
    }
    props.onIsoCorner();
  };

  return (
    <div className="vc-cluster" data-testid="view-cube-cluster" style={{ left: 0, top: 0 }}>
      <CubeWidget
        cubeX={cubeX}
        cubeY={cubeY}
        onFacePick={onFacePick}
        onIsoCorner={onIsoCorner}
        onPointerDown={onCubePointerDown}
        onPointerMove={onCubePointerMove}
        onPointerUp={onCubePointerUp}
      />
    </div>
  );
}
