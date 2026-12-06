import type { ReactElement } from 'react';
import {
  formatLength,
  type CameraState,
  type DisplayUnit,
  type ImageNode,
  type Point2D,
  type Vec2Mm,
} from '@3da/core';
import { imageWorldPlaneFrame, type ImagePlaneFrame } from './imagePlacement';
import type { ScaleImagePoint } from './imageScale';
import './project-images.css';

export type ScaleImageOverlayProps = {
  readonly image: ImageNode;
  readonly point1: ScaleImagePoint | null;
  readonly point2: ScaleImagePoint | null;
  readonly hoverPlaneMm: { readonly x: number; readonly y: number } | null;
  readonly distanceMm: number;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision: number;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly projectToScreen: (
    ptMm: Vec2Mm,
    camera: CameraState,
    viewport: { readonly width: number; readonly height: number },
    frame: ImagePlaneFrame,
  ) => Point2D;
};

function renderTargetNode(pt: Point2D, label: string): ReactElement {
  return (
    <g>
      <circle
        cx={pt.x}
        cy={pt.y}
        r={14}
        fill="rgba(21, 24, 27, 0.78)"
        stroke="#e9eef2"
        strokeWidth={1.5}
      />
      <circle cx={pt.x} cy={pt.y} r={5} fill="none" stroke="#f29d38" strokeWidth={2} />
      <circle cx={pt.x} cy={pt.y} r={1.8} fill="#f29d38" />
      <rect
        x={pt.x - 24}
        y={pt.y + 18}
        width={48}
        height={18}
        rx={6}
        fill="rgba(21, 24, 27, 0.9)"
        stroke="rgba(242, 157, 56, 0.65)"
      />
      <text
        x={pt.x}
        y={pt.y + 30}
        textAnchor="middle"
        fontSize={10.5}
        fill="#e9eef2"
        fontFamily="sans-serif"
      >
        {label}
      </text>
    </g>
  );
}

/** SVG overlay drawing the two amber Scale pick nodes and distance callout (`pi-03`). */
export function ScaleImageOverlay(props: ScaleImageOverlayProps): ReactElement | null {
  const { image, point1, point2, hoverPlaneMm, camera, viewport, projectToScreen } = props;
  if (!point1 && !point2) {
    return null;
  }
  const frame = imageWorldPlaneFrame(image.placement);
  const p1Px = point1 ? projectToScreen(point1.planeMm, camera, viewport, frame) : null;
  const endMm = point2?.planeMm ?? hoverPlaneMm;
  const p2Px = endMm ? projectToScreen(endMm, camera, viewport, frame) : null;
  const distText = formatLength(props.distanceMm, props.displayUnit, {
    precision: props.displayPrecision,
  });

  return (
    <svg
      className="project-image-scale-overlay"
      width={viewport.width}
      height={viewport.height}
      data-testid="scale-image-overlay"
    >
      {p1Px && p2Px ? (
        <line
          x1={p1Px.x}
          y1={p1Px.y}
          x2={p2Px.x}
          y2={p2Px.y}
          stroke="#f29d38"
          strokeWidth={2}
          strokeDasharray="6 4"
        />
      ) : null}
      {p1Px ? renderTargetNode(p1Px, 'Point 1') : null}
      {p1Px && p2Px && point2 ? (
        <>
          {renderTargetNode(p2Px, 'Point 2')}
          <g
            transform={`translate(${((p1Px.x + p2Px.x) / 2).toFixed(1)}, ${((p1Px.y + p2Px.y) / 2 - 22).toFixed(1)})`}
          >
            <rect
              x={-38}
              y={-12}
              width={76}
              height={22}
              rx={11}
              fill="rgba(21, 24, 27, 0.92)"
              stroke="#f29d38"
            />
            <text
              x={0}
              y={3}
              textAnchor="middle"
              fontSize={11}
              fontWeight={600}
              fill="#e9eef2"
              fontFamily="sans-serif"
            >
              {distText}
            </text>
          </g>
        </>
      ) : null}
    </svg>
  );
}
