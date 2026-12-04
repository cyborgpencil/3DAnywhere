import { type ReactElement } from 'react';
import { formatLength, type CameraState, type DisplayUnit, type Vec2Mm } from '@3da/core';
import {
  sampleFaceCircleWorld,
  type HoleDraft,
  type HoleFacePlane,
} from '../../../features/hole/src/index';
import { getLoadedWorldView } from '../world/worldViewLoader';

export type HoleHoverState = {
  readonly screenPx: { readonly x: number; readonly y: number };
  readonly pt2dMm: Vec2Mm;
  readonly plane: HoleFacePlane;
};

export type HoleCanvasOverlayProps = {
  readonly draft: HoleDraft;
  readonly hover: HoleHoverState | null;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision: number;
};

function circlePolygonPoints(
  plane: HoleFacePlane,
  center2d: Vec2Mm,
  radiusMm: number,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
): string {
  const worldView = getLoadedWorldView();
  if (!worldView) return '';
  const worldPts = sampleFaceCircleWorld(plane, center2d, radiusMm, 28);
  const screenPts: string[] = [];
  for (const w of worldPts) {
    const projected = worldView.projectWorldToScreen(w, camera, viewport);
    if (!projected.visible) return '';
    screenPts.push(`${projected.x.toFixed(1)},${projected.y.toFixed(1)}`);
  }
  return screenPts.join(' ');
}

/** SVG overlay for placed Hole turquoise rims and the hovered white dashed preview + X / Y readout. */
export function HoleCanvasOverlay(props: HoleCanvasOverlayProps): ReactElement | null {
  const { draft, hover, camera, viewport, displayUnit, displayPrecision } = props;
  const radius = Math.max(0.25, draft.diameterMm / 2);
  const placedPolys = draft.facePlane
    ? draft.pointsMm
        .map((pt, index) => ({
          key: index,
          points: circlePolygonPoints(
            draft.facePlane as HoleFacePlane,
            pt,
            radius,
            camera,
            viewport,
          ),
        }))
        .filter((item) => item.points !== '')
    : [];
  const hoverPoly = hover
    ? circlePolygonPoints(hover.plane, hover.pt2dMm, radius, camera, viewport)
    : '';
  const chipLeft = hover
    ? Math.min(Math.max(12, hover.screenPx.x + 14), Math.max(12, viewport.width - 170))
    : 0;
  const chipTop = hover
    ? Math.min(Math.max(12, hover.screenPx.y - 34), Math.max(12, viewport.height - 44))
    : 0;

  return (
    <div className="hole-overlay" data-testid="hole-canvas-overlay">
      <svg width={viewport.width} height={viewport.height}>
        {placedPolys.map((item) => (
          <polygon
            key={item.key}
            points={item.points}
            fill="rgba(21, 24, 27, 0.55)"
            stroke="#2ec4c6"
            strokeWidth={2}
            strokeLinejoin="round"
          />
        ))}
        {hoverPoly !== '' ? (
          <polygon
            points={hoverPoly}
            fill="rgba(255, 255, 255, 0.1)"
            stroke="#ffffff"
            strokeWidth={1.4}
            strokeDasharray="3 3"
            strokeLinejoin="round"
          />
        ) : null}
      </svg>
      {hover ? (
        <div
          className="hole-hover-chip"
          style={{ left: chipLeft, top: chipTop }}
          data-testid="hole-hover-readout"
        >
          {`X ${formatLength(hover.pt2dMm.x, displayUnit, { precision: displayPrecision })} · Y ${formatLength(hover.pt2dMm.y, displayUnit, { precision: displayPrecision })} ${displayUnit}`}
        </div>
      ) : null}
    </div>
  );
}
