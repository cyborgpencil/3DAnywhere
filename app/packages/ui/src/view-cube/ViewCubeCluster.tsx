import { useEffect, useRef, useState, type PointerEvent, type ReactElement } from 'react';
import { ViewCubeFan, type ViewToolsProps } from './ViewCubeFan';
import './viewcube.css';
import {
  CARD_SIZE,
  CUBE_SCENE_PX,
  HANDLE_POS,
  RING_BOX_PX,
  RING_ORIGIN,
  SATELLITE_FACES,
  TOUCH_TARGET_PX,
  clampCardPosition,
  exceedsCubeDragThreshold,
  getViewCubeLayout,
  loadCardPosition,
  px,
  satelliteOffset,
  saveCardPosition,
  type CardPosition,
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

const CUBE_OFFSET = (RING_BOX_PX - CUBE_SCENE_PX) / 2;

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
  readonly onFacePick: ViewCubeClusterProps['onFacePick'];
  readonly onIsoCorner: () => void;
  /** Keyboard activation (click with detail 0): no pointer press came first. */
  readonly onKeyboardPick: (target: ViewCubeFace | 'iso') => void;
  readonly onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
  readonly onPointerMove: (event: PointerEvent<HTMLDivElement>) => void;
  readonly onPointerUp: (event: PointerEvent<HTMLDivElement>) => void;
  readonly onPointerCancel: (event: PointerEvent<HTMLDivElement>) => void;
}): ReactElement {
  return (
    <div
      className="vcube"
      style={{ left: px(CUBE_OFFSET), top: px(CUBE_OFFSET) }}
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
            aria-label={`${face.label} view`}
            data-tooltip={`${face.label} view`}
            onClick={(event) => {
              if (event.detail === 0) {
                props.onKeyboardPick(face.id);
                return;
              }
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
        style={{ left: '32px', top: '0px' }}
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

function SatelliteRing(props: {
  readonly onFacePick: ViewCubeClusterProps['onFacePick'];
}): ReactElement {
  const center = RING_BOX_PX / 2;
  return (
    <>
      {SATELLITE_FACES.map((face, index) => {
        const offset = satelliteOffset(index);
        return (
          <button
            key={face.id}
            type="button"
            className="vc-sat"
            data-testid={`view-cube-sat-${face.id}`}
            aria-label={`Go to ${face.label} view`}
            data-tooltip={`${face.label} view`}
            style={{
              left: px(center + offset.x - TOUCH_TARGET_PX / 2),
              top: px(center + offset.y - TOUCH_TARGET_PX / 2),
            }}
            onClick={() => {
              props.onFacePick(face.id, 0.5, 0.5);
            }}
          >
            <span className="vc-sat__chip">{face.short}</span>
          </button>
        );
      })}
    </>
  );
}

type HandlePointer = PointerEvent<HTMLButtonElement>;

function useCardMoveEscape(onCancel: () => void): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      onCancel();
      if (event.defaultPrevented) {
        return;
      }
      void 0;
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [onCancel]);
}

/** Drag-to-move state for the card handle. Never orbits; the cube never moves the card. */
function useCardMove(viewport: ViewCubeClusterProps['viewport']): {
  readonly position: CardPosition;
  readonly moving: boolean;
  readonly onPointerDown: (event: HandlePointer) => void;
  readonly onPointerMove: (event: HandlePointer) => void;
  readonly onPointerUp: (event: HandlePointer) => void;
  readonly onPointerCancel: (event: HandlePointer) => void;
} {
  const [saved, setSaved] = useState<CardPosition | null>(() => loadCardPosition());
  const [live, setLive] = useState<CardPosition | null>(null);
  const grabRef = useRef<{ pointerId: number; dx: number; dy: number } | null>(null);
  const liveRef = useRef<CardPosition | null>(null);

  useCardMoveEscape(() => {
    if (grabRef.current === null) return;
    grabRef.current = null;
    liveRef.current = null;
    setLive(null);
  });
  const fallback = getViewCubeLayout(viewport);
  const position = clampCardPosition(
    live ?? saved ?? { x: fallback.cubeX, y: fallback.cubeY },
    viewport,
  );
  const isActive = (event: HandlePointer): boolean =>
    grabRef.current !== null && grabRef.current.pointerId === event.pointerId;
  const end = (event: HandlePointer, commit: boolean): void => {
    if (!isActive(event)) return;
    event.stopPropagation();
    const next = liveRef.current;
    grabRef.current = null;
    liveRef.current = null;
    setLive(null);
    if (commit && next !== null) {
      setSaved(next);
      saveCardPosition(next);
    }
  };

  return {
    position,
    moving: live !== null,
    onPointerDown: (event) => {
      event.stopPropagation();
      if (grabRef.current !== null || event.button !== 0) {
        return;
      }
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      grabRef.current = {
        pointerId: event.pointerId,
        dx: event.clientX - position.x,
        dy: event.clientY - position.y,
      };
      liveRef.current = position;
      setLive(position);
    },
    onPointerMove: (event) => {
      const grab = grabRef.current;
      if (grab === null || grab.pointerId !== event.pointerId) return;
      event.stopPropagation();
      const next = clampCardPosition(
        { x: event.clientX - grab.dx, y: event.clientY - grab.dy },
        viewport,
      );
      liveRef.current = next;
      setLive(next);
    },
    onPointerUp: (event) => {
      end(event, true);
    },
    onPointerCancel: (event) => {
      end(event, false);
    },
  };
}

type CubePointer = PointerEvent<HTMLDivElement>;
type CubePress = { pointerId: number; x: number; y: number; target: EventTarget | null };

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

/** Cube press: a tap snaps; travel past the threshold orbits. Never moves the card. */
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
  // Clicks that follow a pointer press are handled on pointerup; ignore their duplicate.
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
      pressRef.current = { pointerId: event.pointerId, ...pt, target: event.target };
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
      draggedRef.current = true; // swallow any click the cancel leaves behind
    },
  };
}

/** Movable view-cube card: handle, CSS 3D cube for snaps and drag-to-orbit, and satellite face buttons. */
export function ViewCubeCluster(props: ViewCubeClusterProps): ReactElement {
  const card = useCardMove(props.viewport);
  const cube = useCubePointer(props);

  return (
    <div className="vc-cluster" data-testid="view-cube-cluster" style={{ left: 0, top: 0 }}>
      <div
        className="vc-card"
        data-testid="view-cube-card"
        data-moving={card.moving ? 'true' : 'false'}
        style={{
          left: px(card.position.x),
          top: px(card.position.y),
          width: px(CARD_SIZE.width),
          height: px(CARD_SIZE.height),
        }}
      >
        <button
          type="button"
          className="vc-handle"
          style={{ left: px(HANDLE_POS.x), top: px(HANDLE_POS.y) }}
          data-testid="view-cube-drag-handle"
          aria-label="Move view cube"
          data-tooltip="Drag to move the view cube"
          onPointerDown={card.onPointerDown}
          onPointerMove={card.onPointerMove}
          onPointerUp={card.onPointerUp}
          onPointerCancel={card.onPointerCancel}
        >
          <span className="vc-handle__grip" aria-hidden="true" />
        </button>
        <div
          className="vc-ring"
          data-testid="view-cube-ring"
          style={{
            left: px(RING_ORIGIN.x),
            top: px(RING_ORIGIN.y),
            width: px(RING_BOX_PX),
            height: px(RING_BOX_PX),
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
          <SatelliteRing onFacePick={props.onFacePick} />
        </div>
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
