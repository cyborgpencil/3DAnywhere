import { useEffect, useRef, type PointerEvent, type ReactElement } from 'react';
import type { CameraState } from '@3da/core';
import { cameraRotationKey } from './cubeProjection';
import { ViewCubeFan, type ViewToolsProps } from './ViewCubeFan';
import { ViewCubeSvg } from './ViewCubeSvg';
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
  readonly camera: CameraState;
  readonly lockedFace: ViewCubeFace | null;
  readonly onFacePick: (face: ViewCubeFace) => void;
  readonly onOrbitDrag: (delta: { readonly x: number; readonly y: number }) => void;
  readonly onOrbitStart?: (() => void) | undefined;
  readonly onOrbitCancel?: (() => void) | undefined;
  readonly viewTools?: ViewToolsProps | undefined;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

const VALID_FACES: ReadonlySet<string> = new Set<ViewCubeFace>([
  'front',
  'back',
  'right',
  'left',
  'top',
  'bottom',
]);

const OPPOSITE_FACE: Readonly<Record<ViewCubeFace, ViewCubeFace>> = {
  top: 'bottom',
  bottom: 'top',
  front: 'back',
  back: 'front',
  left: 'right',
  right: 'left',
};

const FACE_TEST_ID_PREFIX = 'view-cube-face-';

function resolveFaceTarget(face: ViewCubeFace, shiftKey: boolean): ViewCubeFace {
  return shiftKey ? OPPOSITE_FACE[face] : face;
}

function applyCubeTap(
  down: {
    readonly target: EventTarget | null;
    readonly shiftKey: boolean;
  },
  onFacePick: ViewCubeClusterProps['onFacePick'],
): boolean {
  if (!(down.target instanceof Element)) {
    return false;
  }
  const faceEl = down.target.closest(`[data-testid^="${FACE_TEST_ID_PREFIX}"]`);
  if (!(faceEl instanceof Element)) {
    return false;
  }
  const testId = faceEl.getAttribute('data-testid') ?? '';
  const face = testId.slice(FACE_TEST_ID_PREFIX.length);
  if (!VALID_FACES.has(face)) {
    return false;
  }
  onFacePick(resolveFaceTarget(face as ViewCubeFace, down.shiftKey));
  return true;
}

type CubePointer = PointerEvent<HTMLDivElement>;
type CubePress = {
  pointerId: number;
  x: number;
  y: number;
  target: EventTarget | null;
  shiftKey: boolean;
};

function tryCapturePointer(element: HTMLDivElement, pointerId: number): void {
  try {
    element.setPointerCapture(pointerId);
  } catch {
    // Synthetic test events may disallow pointer capture.
  }
}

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

/** Cube press: a tap snaps/locks; travel past the threshold orbits freely. */
function useCubePointer(props: ViewCubeClusterProps): {
  readonly onSelectFace: (face: ViewCubeFace, shiftKey: boolean) => void;
  readonly onPointerDown: (event: CubePointer) => void;
  readonly onPointerMove: (event: CubePointer) => void;
  readonly onPointerUp: (event: CubePointer) => void;
  readonly onPointerCancel: (event: CubePointer) => void;
} {
  const pressRef = useRef<CubePress | null>(null);
  const lastRef = useRef<{ x: number; y: number } | null>(null);
  const draggedRef = useRef(false);
  const pickedRef = useRef(false);
  const onFacePickRef = useRef(props.onFacePick);
  onFacePickRef.current = props.onFacePick;
  useCubeEscapeCancel(pressRef, lastRef, draggedRef, props.onOrbitCancel);

  const active = (event: CubePointer): CubePress | null =>
    pressRef.current?.pointerId === event.pointerId ? pressRef.current : null;
  const finish = (event: CubePointer, tap: boolean): void => {
    const press = active(event);
    if (press === null) return;
    pressRef.current = null;
    lastRef.current = null;
    if (tap && !draggedRef.current) {
      pickedRef.current = applyCubeTap(press, (face) => {
        onFacePickRef.current(face);
      });
    }
  };

  return {
    onSelectFace: (face, shiftKey) => {
      if (!draggedRef.current && !pickedRef.current) {
        onFacePickRef.current(resolveFaceTarget(face, shiftKey));
      }
    },
    onPointerDown: (event) => {
      if (pressRef.current !== null || event.button !== 0) {
        return;
      }
      tryCapturePointer(event.currentTarget, event.pointerId);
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

/** Bottom-right camera-synced SVG view cube (face tap locks in Ortho; drag rotates) and 6-button fan. */
export function ViewCubeCluster(props: ViewCubeClusterProps): ReactElement {
  const pos = getViewCubeLayout(props.viewport);
  const cube = useCubePointer(props);
  const rotationKey = cameraRotationKey(props.camera);
  const projectionAttr = props.camera.projection === 'orthographic' ? 'ortho' : 'persp';

  return (
    <div className="vc-cluster" data-testid="view-cube-cluster" style={{ left: 0, top: 0 }}>
      <div
        className="vc-card"
        data-testid="view-cube-card"
        data-view-locked={props.lockedFace ?? 'none'}
        data-projection={projectionAttr}
        style={{
          left: px(pos.cubeX),
          top: px(pos.cubeY),
          width: px(CARD_SIZE.width),
          height: px(CARD_SIZE.height),
        }}
      >
        <div
          className="vcube"
          style={{ left: px(CUBE_ORIGIN_IN_CARD.x), top: px(CUBE_ORIGIN_IN_CARD.y) }}
          data-testid="view-cube"
          onPointerDown={cube.onPointerDown}
          onPointerMove={cube.onPointerMove}
          onPointerUp={cube.onPointerUp}
          onPointerCancel={cube.onPointerCancel}
        >
          <ViewCubeSvg
            camera={props.camera}
            rotationKey={rotationKey}
            lockedFace={props.lockedFace}
            onSelectFace={cube.onSelectFace}
          />
        </div>
        {props.viewTools ? (
          <ViewCubeFan viewTools={props.viewTools} onButtonHint={props.onButtonHint} />
        ) : null}
      </div>
    </div>
  );
}
