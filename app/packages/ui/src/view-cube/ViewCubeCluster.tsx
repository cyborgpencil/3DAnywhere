import { useEffect, useRef, type PointerEvent, type ReactElement } from 'react';
import { ViewCubeFan, type ViewToolsProps } from './ViewCubeFan';
import './viewcube.css';
import {
  CARD_SIZE,
  CUBE_ORIGIN_IN_CARD,
  exceedsCubeDragThreshold,
  getViewCubeLayout,
  px,
} from './viewCubeLayout';

export type ViewCubeFace = 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right';
export type ViewCubeClusterProps = {
  readonly viewport: { readonly width: number; readonly height: number };
  readonly onFacePick: (face: ViewCubeFace, u: number, v: number) => void;
  readonly onIsoCorner: () => void;
  readonly onOrbitDrag: (delta: { readonly x: number; readonly y: number }) => void;
  readonly onOrbitStart?: (() => void) | undefined;
  readonly onOrbitCancel?: (() => void) | undefined;
  readonly viewTools?: ViewToolsProps | undefined;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

const FACES: readonly { id: ViewCubeFace; label: string; title: string }[] = [
  { id: 'front', label: 'FRT', title: 'Front view (Shift+click for Back)' },
  { id: 'back', label: 'BCK', title: 'Back view' },
  { id: 'right', label: 'RGT', title: 'Right view (Shift+click for Left)' },
  { id: 'left', label: 'LFT', title: 'Left view' },
  { id: 'top', label: 'TOP', title: 'Top view (Shift+click for Bottom)' },
  { id: 'bottom', label: 'BOT', title: 'Bottom view' },
];

const OPPOSITE_FACE: Readonly<Record<ViewCubeFace, ViewCubeFace>> = {
  top: 'bottom',
  bottom: 'top',
  front: 'back',
  back: 'front',
  left: 'right',
  right: 'left',
};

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
  down: {
    readonly x: number;
    readonly y: number;
    readonly target: EventTarget | null;
    readonly shiftKey: boolean;
  },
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
  const targetFace = down.shiftKey ? OPPOSITE_FACE[face] : face;
  onFacePick(targetFace, uv.u, uv.v);
  return true;
}

function CubeWidget(props: {
  readonly onFacePick: ViewCubeClusterProps['onFacePick'];
  readonly onIsoCorner: () => void;
  readonly onKeyboardPick: (target: ViewCubeFace | 'iso') => void;
  readonly onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
  readonly onPointerMove: (event: PointerEvent<HTMLDivElement>) => void;
  readonly onPointerUp: (event: PointerEvent<HTMLDivElement>) => void;
  readonly onPointerCancel: (event: PointerEvent<HTMLDivElement>) => void;
}): ReactElement {
  return (
    <div
      className="vcube"
      style={{ left: px(CUBE_ORIGIN_IN_CARD.x), top: px(CUBE_ORIGIN_IN_CARD.y) }}
      data-testid="view-cube"
      onPointerDown={props.onPointerDown}
      onPointerMove={props.onPointerMove}
      onPointerUp={props.onPointerUp}
      onPointerCancel={props.onPointerCancel}
    >
      <div className="vcube__rig">
        {FACES.map((face) => (
          <button
            key={face.id}
            type="button"
            className={`vcube__face vcube__face--${face.id}`}
            data-testid={`view-cube-face-${face.id}`}
            aria-label={face.title}
            data-tooltip={face.title}
            onClick={(event) => {
              const targetFace = event.shiftKey ? OPPOSITE_FACE[face.id] : face.id;
              if (event.detail === 0) {
                props.onKeyboardPick(targetFace);
                return;
              }
              const uv = faceUv(event);
              props.onFacePick(targetFace, uv.u, uv.v);
            }}
          >
            {face.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="vcube__iso"
        aria-label="Iso view"
        data-tooltip="Iso view"
        data-testid="view-cube-corner-iso-ne"
        onClick={(event) => {
          event.stopPropagation();
          if (event.detail === 0) {
            props.onKeyboardPick('iso');
            return;
          }
          props.onIsoCorner();
        }}
      />
    </div>
  );
}

type CubePointer = PointerEvent<HTMLDivElement>;
type CubePress = {
  pointerId: number;
  x: number;
  y: number;
  target: EventTarget | null;
  shiftKey: boolean;
};

function useCubeEscapeCancel(
  pressRef: { current: CubePress | null },
  lastRef: { current: { x: number; y: number } | null },
  draggedRef: { current: boolean },
  onOrbitCancel?: () => void,
): void {
  const onOrbitCancelRef = useRef(onOrbitCancel);
  onOrbitCancelRef.current = onOrbitCancel;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || pressRef.current === null) return;
      event.preventDefault();
      event.stopPropagation();
      const wasDragging = draggedRef.current;
      pressRef.current = null;
      lastRef.current = null;
      draggedRef.current = true;
      if (wasDragging) {
        onOrbitCancelRef.current?.();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [draggedRef, lastRef, pressRef]);
}

/** Cube press: a tap snaps; travel past the threshold orbits. */
function useCubePointer(props: ViewCubeClusterProps): {
  readonly onFacePick: ViewCubeClusterProps['onFacePick'];
  readonly onIsoCorner: () => void;
  readonly onKeyboardPick: (target: ViewCubeFace | 'iso') => void;
  readonly onPointerDown: (event: CubePointer) => void;
  readonly onPointerMove: (event: CubePointer) => void;
  readonly onPointerUp: (event: CubePointer) => void;
  readonly onPointerCancel: (event: CubePointer) => void;
} {
  const pressRef = useRef<CubePress | null>(null);
  const lastRef = useRef<{ x: number; y: number } | null>(null);
  const draggedRef = useRef(false);
  const pickedRef = useRef(false);
  useCubeEscapeCancel(pressRef, lastRef, draggedRef, props.onOrbitCancel);

  const active = (event: CubePointer): CubePress | null =>
    pressRef.current?.pointerId === event.pointerId ? pressRef.current : null;
  const finish = (event: CubePointer, tap: boolean): void => {
    const press = active(event);
    if (press === null) return;
    pressRef.current = null;
    lastRef.current = null;
    if (tap && !draggedRef.current) {
      pickedRef.current = applyCubeTap(press, props.onFacePick, props.onIsoCorner);
    }
  };
  const guarded = (): boolean => draggedRef.current || pickedRef.current;

  return {
    onFacePick: (face, u, v) => {
      if (!guarded()) props.onFacePick(face, u, v);
    },
    onIsoCorner: () => {
      if (!guarded()) props.onIsoCorner();
    },
    onKeyboardPick: (target) => {
      if (target === 'iso') props.onIsoCorner();
      else props.onFacePick(target, 0.5, 0.5);
    },
    onPointerDown: (event) => {
      if (pressRef.current !== null || event.button !== 0) {
        return;
      }
      event.currentTarget.setPointerCapture(event.pointerId);
      const pt = { x: event.clientX, y: event.clientY };
      pressRef.current = {
        pointerId: event.pointerId,
        ...pt,
        target: event.target,
        shiftKey: event.shiftKey,
      };
      lastRef.current = pt;
      draggedRef.current = false;
      pickedRef.current = false;
    },
    onPointerMove: (event) => {
      const press = active(event);
      const last = lastRef.current;
      if (press === null || last === null) return;
      const pt = { x: event.clientX, y: event.clientY };
      lastRef.current = pt;
      if (!draggedRef.current) {
        if (!exceedsCubeDragThreshold(press, pt)) return;
        draggedRef.current = true;
        props.onOrbitStart?.();
      }
      const delta = { x: pt.x - last.x, y: pt.y - last.y };
      if (delta.x !== 0 || delta.y !== 0) props.onOrbitDrag(delta);
    },
    onPointerUp: (event) => {
      finish(event, true);
    },
    onPointerCancel: (event) => {
      finish(event, false);
      draggedRef.current = true;
    },
  };
}

/** Bottom-right CSS 3D view cube (snaps and drag-to-orbit) and 6-button view-tool fan. */
export function ViewCubeCluster(props: ViewCubeClusterProps): ReactElement {
  const pos = getViewCubeLayout(props.viewport);
  const cube = useCubePointer(props);

  return (
    <div className="vc-cluster" data-testid="view-cube-cluster" style={{ left: 0, top: 0 }}>
      <div
        className="vc-card"
        data-testid="view-cube-card"
        style={{
          left: px(pos.cubeX),
          top: px(pos.cubeY),
          width: px(CARD_SIZE.width),
          height: px(CARD_SIZE.height),
        }}
      >
        <CubeWidget
          onFacePick={cube.onFacePick}
          onIsoCorner={cube.onIsoCorner}
          onKeyboardPick={cube.onKeyboardPick}
          onPointerDown={cube.onPointerDown}
          onPointerMove={cube.onPointerMove}
          onPointerUp={cube.onPointerUp}
          onPointerCancel={cube.onPointerCancel}
        />
        {props.viewTools ? (
          <ViewCubeFan
            viewTools={props.viewTools}
            onIsoCorner={props.onIsoCorner}
            onButtonHint={props.onButtonHint}
          />
        ) : null}
      </div>
    </div>
  );
}
