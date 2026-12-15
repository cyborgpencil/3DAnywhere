import { useEffect, useRef, useState, type PointerEvent, type ReactElement } from 'react';
import { isFeatureEnabled, type CameraState, type ImperativeCameraHost } from '@3da/core';
import { cameraRotationKey, faceUvAt, type CubeQuad } from './cubeProjection';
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
export type CubeFacePick = {
  readonly face: ViewCubeFace;
  readonly u: number;
  readonly v: number;
  readonly shiftKey: boolean;
};
export type ViewCubeClusterProps = {
  readonly viewport: { readonly width: number; readonly height: number };
  readonly camera: CameraState;
  readonly lockedFace: ViewCubeFace | null;
  readonly onFacePick: (pick: CubeFacePick) => void;
  readonly onOrbitDrag: (delta: { readonly x: number; readonly y: number }) => void;
  readonly onOrbitStart?: (() => void) | undefined;
  readonly onOrbitCancel?: (() => void) | undefined;
  readonly viewTools?: ViewToolsProps | undefined;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
  readonly imperativeCamera?: ImperativeCameraHost | undefined;
};

const VALID_FACES: ReadonlySet<string> = new Set<ViewCubeFace>([
  'front',
  'back',
  'right',
  'left',
  'top',
  'bottom',
]);

const FACE_TEST_ID_PREFIX = 'view-cube-face-';
const CENTRE_UV = { u: 0.5, v: 0.5 };

function readQuad(faceEl: Element): CubeQuad | null {
  const raw = faceEl.getAttribute('data-quad');
  if (!raw) return null;
  const pts: { x: number; y: number }[] = [];
  for (const pair of raw.split(' ')) {
    const [xs, ys] = pair.split(',');
    const x = Number(xs);
    const y = Number(ys);
    if (Number.isNaN(x) || Number.isNaN(y)) return null;
    pts.push({ x, y });
  }
  const a = pts[0];
  const b = pts[1];
  const c = pts[2];
  const d = pts[3];
  if (!a || !b || !c || !d || pts.length !== 4) return null;
  return [a, b, c, d];
}

function uvFromPress(faceEl: Element, x: number, y: number): { u: number; v: number } {
  const svg = faceEl.closest('svg');
  const quad = readQuad(faceEl);
  if (!(svg instanceof SVGSVGElement) || quad === null) return CENTRE_UV;
  const ctm = svg.getScreenCTM();
  if (!ctm) return CENTRE_UV;
  const pt = svg.createSVGPoint();
  pt.x = x;
  pt.y = y;
  const local = pt.matrixTransform(ctm.inverse());
  return faceUvAt(quad, { x: local.x, y: local.y });
}

function applyCubeTap(down: CubePress, onFacePick: (pick: CubeFacePick) => void): boolean {
  if (!(down.target instanceof Element)) return false;
  const faceEl = down.target.closest(`[data-testid^="${FACE_TEST_ID_PREFIX}"]`);
  if (!(faceEl instanceof Element)) return false;
  const face = (faceEl.getAttribute('data-testid') ?? '').slice(FACE_TEST_ID_PREFIX.length);
  if (!VALID_FACES.has(face)) return false;
  const uv = uvFromPress(faceEl, down.x, down.y);
  onFacePick({ face: face as ViewCubeFace, u: uv.u, v: uv.v, shiftKey: down.shiftKey });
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
  onOrbitCancel: (() => void) | undefined,
  releaseGrab: () => void,
): void {
  const onOrbitCancelRef = useRef(onOrbitCancel);
  const releaseRef = useRef(releaseGrab);
  onOrbitCancelRef.current = onOrbitCancel;
  releaseRef.current = releaseGrab;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || pressRef.current === null) return;
      event.preventDefault();
      event.stopPropagation();
      const wasDragging = draggedRef.current;
      pressRef.current = null;
      lastRef.current = null;
      draggedRef.current = true;
      releaseRef.current();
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
  readonly grabbing: boolean;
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
  const [grabbing, setGrabbing] = useState(false);
  const onFacePickRef = useRef(props.onFacePick);
  onFacePickRef.current = props.onFacePick;
  useCubeEscapeCancel(pressRef, lastRef, draggedRef, props.onOrbitCancel, () => {
    setGrabbing(false);
  });

  const active = (event: CubePointer): CubePress | null =>
    pressRef.current?.pointerId === event.pointerId ? pressRef.current : null;
  const finish = (event: CubePointer, tap: boolean): void => {
    const press = active(event);
    setGrabbing(false);
    if (press === null) return;
    pressRef.current = null;
    lastRef.current = null;
    if (tap && !draggedRef.current) {
      pickedRef.current = applyCubeTap(press, (pick) => {
        onFacePickRef.current(pick);
      });
    }
  };

  return {
    grabbing,
    onSelectFace: (face, shiftKey) => {
      if (!draggedRef.current && !pickedRef.current) {
        onFacePickRef.current({ face, u: 0.5, v: 0.5, shiftKey });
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
        setGrabbing(true);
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

function LiveViewCube(props: {
  readonly camera: CameraState;
  readonly imperativeCamera: ImperativeCameraHost | undefined;
  readonly lockedFace: ViewCubeFace | null;
  readonly grabbing: boolean;
  readonly onSelectFace: (face: ViewCubeFace, shiftKey: boolean) => void;
  readonly onPointerDown: (event: CubePointer) => void;
  readonly onPointerMove: (event: CubePointer) => void;
  readonly onPointerUp: (event: CubePointer) => void;
  readonly onPointerCancel: (event: CubePointer) => void;
}): ReactElement {
  const { imperativeCamera } = props;
  const activeImperative = Boolean(
    imperativeCamera && isFeatureEnabled('imperativeCameraOverlays'),
  );
  const [liveCamera, setLiveCamera] = useState<CameraState>(() =>
    activeImperative && imperativeCamera ? imperativeCamera.getCamera() : props.camera,
  );

  useEffect(() => {
    if (!imperativeCamera || !isFeatureEnabled('imperativeCameraOverlays')) return undefined;
    const sync = (cam: CameraState): void => {
      const nextKey = cameraRotationKey(cam);
      setLiveCamera((prev) => (cameraRotationKey(prev) === nextKey ? prev : cam));
    };
    sync(imperativeCamera.getCamera());
    return imperativeCamera.subscribeFrame(sync, 'overlay');
  }, [imperativeCamera]);

  const effectiveCamera = activeImperative ? liveCamera : props.camera;
  const rotationKey = cameraRotationKey(effectiveCamera);

  return (
    <div
      className={props.grabbing ? 'vcube vcube--grabbing' : 'vcube'}
      style={{ left: px(CUBE_ORIGIN_IN_CARD.x), top: px(CUBE_ORIGIN_IN_CARD.y) }}
      data-testid="view-cube"
      data-cursor={props.grabbing ? 'grabbing' : 'grab'}
      data-rotation-key={rotationKey}
      onPointerDown={props.onPointerDown}
      onPointerMove={props.onPointerMove}
      onPointerUp={props.onPointerUp}
      onPointerCancel={props.onPointerCancel}
    >
      <ViewCubeSvg
        camera={effectiveCamera}
        rotationKey={rotationKey}
        lockedFace={props.lockedFace}
        onSelectFace={props.onSelectFace}
      />
    </div>
  );
}

/** Bottom-right camera-synced SVG view cube (face tap locks in Ortho; drag rotates) and 6-button fan. */
export function ViewCubeCluster(props: ViewCubeClusterProps): ReactElement {
  const pos = getViewCubeLayout(props.viewport);
  const cube = useCubePointer(props);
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
        <LiveViewCube
          camera={props.camera}
          imperativeCamera={props.imperativeCamera}
          lockedFace={props.lockedFace}
          grabbing={cube.grabbing}
          onSelectFace={cube.onSelectFace}
          onPointerDown={cube.onPointerDown}
          onPointerMove={cube.onPointerMove}
          onPointerUp={cube.onPointerUp}
          onPointerCancel={cube.onPointerCancel}
        />
        {props.viewTools ? (
          <ViewCubeFan viewTools={props.viewTools} onButtonHint={props.onButtonHint} />
        ) : null}
      </div>
    </div>
  );
}
