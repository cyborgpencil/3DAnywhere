import type { ReactElement } from 'react';
import {
  resolveImageSizeMm,
  type CameraState,
  type ImageNode,
  type Point2D,
  type ProjectDocument,
  type Vec2Mm,
} from '@3da/core';
import {
  formatPlaneSourceLabel,
  imageWorldPlaneFrame,
  type FacePlaneInfo,
  type ImagePlaneFrame,
} from './imagePlacement';
import './project-images.css';

export type PlaceImageOverlayProps = {
  readonly doc: ProjectDocument;
  readonly image: ImageNode;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly projectToScreen: (
    ptMm: Vec2Mm,
    camera: CameraState,
    viewport: { readonly width: number; readonly height: number },
    frame: ImagePlaneFrame,
  ) => Point2D;
  readonly formatFaceLabel?:
    ((role: string, featureName: string, plane?: FacePlaneInfo) => string) | undefined;
};

/** Draws the faint turquoise dashed border and plane readout chip during Place preview (`pi-02`). */
export function PlaceImageOverlay(props: PlaceImageOverlayProps): ReactElement | null {
  const { doc, image, camera, viewport, projectToScreen, formatFaceLabel } = props;
  const frame = imageWorldPlaneFrame(image.placement);
  const size = resolveImageSizeMm(image);
  const hw = size.widthMm / 2;
  const hh = size.heightMm / 2;
  const corners = [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
  ];
  const screenCorners = corners.map((c) => projectToScreen(c, camera, viewport, frame));
  const pointsAttr = screenCorners.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  let minY = Infinity;
  let sumX = 0;
  for (const p of screenCorners) {
    sumX += p.x;
    if (p.y < minY) minY = p.y;
  }
  const labelX = Math.max(120, Math.min(viewport.width - 140, sumX / screenCorners.length));
  const labelY = Math.max(52, Math.min(viewport.height - 64, minY - 12));
  const pct = String(Math.round(image.opacity * 100));
  const chipText = `${formatPlaneSourceLabel(doc, image.placement, formatFaceLabel)} · ${pct}%`;

  return (
    <svg
      className="project-image-scale-overlay"
      width={viewport.width}
      height={viewport.height}
      data-testid="place-image-overlay"
    >
      <polygon
        points={pointsAttr}
        fill="none"
        stroke="#2ec4c6"
        strokeWidth={1.6}
        strokeDasharray="6 5"
        opacity={0.75}
      />
      <g transform={`translate(${labelX.toFixed(1)}, ${labelY.toFixed(1)})`}>
        <rect
          x={-110}
          y={-18}
          width={220}
          height={22}
          rx={11}
          fill="rgba(21, 24, 27, 0.88)"
          stroke="rgba(46, 196, 198, 0.55)"
        />
        <text x={0} y={-3} textAnchor="middle" fontSize={11} fill="#e9eef2" fontFamily="sans-serif">
          {chipText}
        </text>
      </g>
    </svg>
  );
}
