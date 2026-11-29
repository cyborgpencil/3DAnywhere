import { useRef, type PointerEvent, type ReactElement } from 'react';
import { UiIcon, type UiIconName } from '../components/Icons';
import './viewcube.css';
import { getViewCubeLayout, px } from './viewCubeLayout';

export type ViewCubeFace = 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right';
export type ViewCubeClusterProps = {
  readonly viewport: { readonly width: number; readonly height: number };
  readonly projection: 'orthographic' | 'perspective';
  readonly sketchNormal: boolean;
  readonly onFacePick: (face: ViewCubeFace, u: number, v: number) => void;
  readonly onIsoCorner: () => void;
  readonly onRoll: (sign: 1 | -1) => void;
  readonly onHome: () => void;
  readonly onFitAll: () => void;
  readonly onZoom: (scaleOut: boolean) => void;
  readonly onPanHint: () => void;
  readonly onToggleProjection: () => void;
  readonly onLookAt: () => void;
  readonly onOrbitDrag: (delta: { readonly x: number; readonly y: number }) => void;
};

type ClusterBtn = {
  readonly id: string;
  readonly label: string;
  readonly onClick: () => void;
  readonly icon?: UiIconName | undefined;
  readonly text?: string | undefined;
  readonly on?: boolean | undefined;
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

function clusterButtons(props: ViewCubeClusterProps): {
  readonly row1: readonly ClusterBtn[];
  readonly row2: readonly ClusterBtn[];
} {
  return {
    row1: [
      {
        id: 'roll-left',
        label: 'Roll 90° counter-clockwise',
        onClick: (): void => {
          props.onRoll(-1);
        },
        text: '↺',
      },
      { id: 'home', label: 'Home view', onClick: props.onHome, icon: 'home' },
      {
        id: 'roll-right',
        label: 'Roll 90° clockwise',
        onClick: (): void => {
          props.onRoll(1);
        },
        text: '↻',
      },
      { id: 'fit', label: 'Fit all', onClick: props.onFitAll, text: '⤢' },
      {
        id: 'zoom-in',
        label: 'Zoom in',
        onClick: (): void => {
          props.onZoom(false);
        },
        text: '+',
      },
    ],
    row2: [
      {
        id: 'zoom-out',
        label: 'Zoom out',
        onClick: (): void => {
          props.onZoom(true);
        },
        text: '−',
      },
      {
        id: 'pan',
        label: 'Pan (two fingers or Shift+middle mouse)',
        onClick: props.onPanHint,
        icon: 'pan',
      },
      {
        id: 'projection',
        label: 'Toggle perspective / orthographic',
        onClick: props.onToggleProjection,
        icon: 'cube',
        on: props.projection === 'orthographic',
      },
      { id: 'look-at', label: 'Look at sketch', onClick: props.onLookAt, icon: 'eye' },
    ],
  };
}

function ClusterButtonRow(props: {
  readonly buttons: readonly ClusterBtn[];
  readonly cubeX: number;
  readonly top: number;
}): ReactElement {
  return (
    <>
      {props.buttons.map((btn, i) => (
        <button
          key={btn.id}
          type="button"
          className={`vb${btn.on ? ' vb--on' : ''}`}
          style={{ left: px(props.cubeX - 140 + i * 27), top: px(props.top) }}
          aria-label={btn.label}
          title={btn.label}
          onClick={btn.onClick}
          data-testid={`view-cube-${btn.id}`}
        >
          {btn.icon ? <UiIcon name={btn.icon} size={13} /> : btn.text}
        </button>
      ))}
    </>
  );
}

function CubeWidget(props: {
  readonly cubeX: number;
  readonly cubeY: number;
  readonly onFacePick: ViewCubeClusterProps['onFacePick'];
  readonly onIsoCorner: () => void;
  readonly onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
  readonly onPointerMove: (event: PointerEvent<HTMLDivElement>) => void;
  readonly onPointerUp: () => void;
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

/** View cube and two button rows matching design/DESIGN.md §8 and chrome.py (x=618, y=212). */
export function ViewCubeCluster(props: ViewCubeClusterProps): ReactElement {
  const { cubeX, cubeY } = getViewCubeLayout(props.viewport);
  const lastRef = useRef<{ x: number; y: number } | null>(null);
  const rows = clusterButtons(props);

  const onCubePointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.target instanceof Element && event.target.closest('button')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    lastRef.current = { x: event.clientX, y: event.clientY };
  };
  const onCubePointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const last = lastRef.current;
    if (last === null) return;
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    lastRef.current = { x: event.clientX, y: event.clientY };
    if (dx !== 0 || dy !== 0) {
      props.onOrbitDrag({ x: dx, y: dy });
    }
  };
  const onCubePointerUp = (): void => {
    lastRef.current = null;
  };

  return (
    <div className="vc-cluster" data-testid="view-cube-cluster" style={{ left: 0, top: 0 }}>
      <ClusterButtonRow buttons={rows.row1} cubeX={cubeX} top={cubeY} />
      <ClusterButtonRow buttons={rows.row2} cubeX={cubeX} top={cubeY + 27} />
      <CubeWidget
        cubeX={cubeX}
        cubeY={cubeY}
        onFacePick={props.onFacePick}
        onIsoCorner={props.onIsoCorner}
        onPointerDown={onCubePointerDown}
        onPointerMove={onCubePointerMove}
        onPointerUp={onCubePointerUp}
      />
    </div>
  );
}
