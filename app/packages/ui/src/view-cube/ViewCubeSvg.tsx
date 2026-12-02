import { memo, type KeyboardEvent, type ReactElement } from 'react';
import type { CameraState } from '@3da/core';
import { projectCubeFaces, type ProjectedCubeFace } from './cubeProjection';
import type { ViewCubeFaceId } from './viewCubeLayout';

export type ViewCubeSvgProps = {
  readonly camera: CameraState;
  readonly rotationKey: string;
  readonly lockedFace: ViewCubeFaceId | null;
  readonly onSelectFace: (face: ViewCubeFaceId, shiftKey: boolean) => void;
};

function faceTooltip(face: ProjectedCubeFace, isLocked: boolean): string {
  return isLocked ? `${face.title} — Locked (tap to unlock)` : face.title;
}

function CubeFaceEdges(props: { readonly face: ProjectedCubeFace }): ReactElement {
  return (
    <>
      {props.face.edges.map((edge, idx) => (
        <line
          key={idx}
          x1={edge.x1.toFixed(2)}
          y1={edge.y1.toFixed(2)}
          x2={edge.x2.toFixed(2)}
          y2={edge.y2.toFixed(2)}
          className={`vcube__edge vcube__edge--${edge.axis}`}
          strokeWidth={1.5}
          strokeLinecap="round"
        />
      ))}
    </>
  );
}

function CubeFaceGroup(props: {
  readonly face: ProjectedCubeFace;
  readonly isLocked: boolean;
  readonly onSelectFace: (face: ViewCubeFaceId, shiftKey: boolean) => void;
}): ReactElement {
  const { face, isLocked, onSelectFace } = props;
  const tip = faceTooltip(face, isLocked);
  const handleKeyDown = (event: KeyboardEvent<SVGGElement>): void => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      onSelectFace(face.id, event.shiftKey);
    }
  };
  return (
    <g
      className={`vcube__face-group${isLocked ? ' vcube__face-group--locked' : ''}`}
      role="button"
      tabIndex={0}
      data-testid={`view-cube-face-${face.id}`}
      data-locked={isLocked ? 'true' : 'false'}
      aria-pressed={isLocked}
      aria-label={tip}
      data-tooltip={tip}
      onClick={(event) => {
        if (event.detail === 0) {
          onSelectFace(face.id, event.shiftKey);
        }
      }}
      onKeyDown={handleKeyDown}
    >
      <polygon
        className="vcube__face-poly"
        points={face.points}
        fill={isLocked ? '#2ec4c6' : face.fill}
        fillOpacity={isLocked ? 0.9 : 1}
        stroke="none"
      />
      <CubeFaceEdges face={face} />
      <polygon
        className="vcube__face-outline"
        points={face.points}
        fill="none"
        stroke={isLocked ? '#e9fbfb' : 'none'}
        strokeWidth={isLocked ? 2 : 0}
        strokeLinejoin="round"
      />
      <text
        className="vcube__label"
        transform={face.labelTransform}
        fontSize={face.labelFontSize}
        fill={isLocked ? '#0d1f20' : '#d9dde1'}
        textAnchor="middle"
        dominantBaseline="central"
      >
        {face.label}
      </text>
    </g>
  );
}

function LockBadge(props: { readonly x: number; readonly y: number }): ReactElement {
  return (
    <g
      className="vcube__lock-badge"
      data-testid="view-cube-lock-badge"
      transform={`translate(${props.x.toFixed(1)},${props.y.toFixed(1)})`}
      aria-hidden="true"
    >
      <circle r={7.5} fill="#1b1e21" stroke="#2ec4c6" strokeWidth={1.6} />
      <path
        d="M-3 0.5h6v3.8h-6z M-1.8 0.5v-1.9a1.8 1.8 0 0 1 3.6 0v1.9"
        fill="none"
        stroke="#2ec4c6"
        strokeWidth={1.35}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  );
}

function ViewCubeSvgInner(props: ViewCubeSvgProps): ReactElement {
  const faces = projectCubeFaces(props.camera);
  const lockedVisible = props.lockedFace
    ? faces.find((face) => face.id === props.lockedFace)
    : undefined;
  return (
    <svg
      className="vcube__svg"
      width={84}
      height={84}
      viewBox="0 0 84 84"
      role="img"
      aria-label="View cube"
    >
      {faces.map((face) => (
        <CubeFaceGroup
          key={face.id}
          face={face}
          isLocked={props.lockedFace === face.id}
          onSelectFace={props.onSelectFace}
        />
      ))}
      {lockedVisible ? (
        <LockBadge x={lockedVisible.badgePos.x} y={lockedVisible.badgePos.y} />
      ) : null}
    </svg>
  );
}

/** Camera-synced SVG view cube; re-renders only when orientation quaternion or lock changes. */
export const ViewCubeSvg = memo(
  ViewCubeSvgInner,
  (prev, next) => prev.rotationKey === next.rotationKey && prev.lockedFace === next.lockedFace,
);
