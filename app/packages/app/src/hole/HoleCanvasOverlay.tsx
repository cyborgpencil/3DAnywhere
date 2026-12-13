import { type ReactElement } from 'react';
import { formatLength, type CameraState, type DisplayUnit, type Vec2Mm } from '@3da/core';
import {
  computeReferenceMeasureSegment,
  face2DToWorldPoint,
  sampleFaceCircleWorld,
  type HoleDraft,
  type HoleFacePlane,
} from '../../../features/hole/src/index';
import { getLoadedWorldView } from '../world/worldViewLoader';
import { formatHoleHoverReadout } from './holeHoverReadout';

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

function project2dToScreen(
  plane: HoleFacePlane,
  pt2d: Vec2Mm,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
): { readonly x: number; readonly y: number; readonly visible: boolean } | null {
  const worldView = getLoadedWorldView();
  if (!worldView) return null;
  return worldView.projectWorldToScreen(face2DToWorldPoint(plane, pt2d), camera, viewport);
}

function buildRefOverlay(
  draft: HoleDraft,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
) {
  const ref = draft.reference ?? null;
  if (!ref || !draft.facePlane) return null;
  const plane = draft.facePlane;
  const worldView = getLoadedWorldView();
  if (!worldView) return null;
  const a = worldView.projectWorldToScreen(ref.anchorWorldMm, camera, viewport);
  const b = ref.endWorldMm
    ? worldView.projectWorldToScreen(ref.endWorldMm, camera, viewport)
    : null;
  const activePt = draft.pointsMm[draft.pointsMm.length - 1];
  const measure = activePt ? computeReferenceMeasureSegment(ref, activePt) : null;
  const mFrom = measure ? project2dToScreen(plane, measure.from2d, camera, viewport) : null;
  const mTo = measure ? project2dToScreen(plane, measure.to2d, camera, viewport) : null;
  return { a, b, measure, mFrom, mTo };
}

function buildSpacingOverlay(
  draft: HoleDraft,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
) {
  if (!draft.facePlane || draft.pointsMm.length < 2) return null;
  const p0 = draft.pointsMm[0];
  const p1 = draft.pointsMm[1];
  if (!p0 || !p1) return null;
  const s0 = project2dToScreen(draft.facePlane, p0, camera, viewport);
  const s1 = project2dToScreen(draft.facePlane, p1, camera, viewport);
  if (!s0?.visible || !s1?.visible) return null;
  const distanceMm = Math.round(Math.hypot(p1.x - p0.x, p1.y - p0.y) * 1000) / 1000;
  return { s0, s1, distanceMm, overlap: distanceMm < draft.diameterMm - 1e-4 };
}

function RefOverlayGraphics({
  refOverlay,
}: {
  readonly refOverlay: ReturnType<typeof buildRefOverlay>;
}): ReactElement | null {
  if (!refOverlay || !refOverlay.a.visible) return null;
  return (
    <g data-testid="hole-ref-highlight">
      {refOverlay.b && refOverlay.b.visible ? (
        <line
          x1={refOverlay.a.x}
          y1={refOverlay.a.y}
          x2={refOverlay.b.x}
          y2={refOverlay.b.y}
          stroke="#2ec4c6"
          strokeWidth={3.2}
          strokeLinecap="round"
        />
      ) : (
        <circle
          cx={refOverlay.a.x}
          cy={refOverlay.a.y}
          r={5.5}
          fill="#2ec4c6"
          stroke="#15181b"
          strokeWidth={1.6}
        />
      )}
      {refOverlay.mFrom && refOverlay.mTo && refOverlay.mFrom.visible && refOverlay.mTo.visible ? (
        <line
          x1={refOverlay.mFrom.x}
          y1={refOverlay.mFrom.y}
          x2={refOverlay.mTo.x}
          y2={refOverlay.mTo.y}
          stroke="#ff8a3d"
          strokeWidth={1.6}
          strokeDasharray="4 3"
        />
      ) : null}
    </g>
  );
}

function RefOffsetBadge({
  refOverlay,
  viewport,
  displayUnit,
  displayPrecision,
}: {
  readonly refOverlay: ReturnType<typeof buildRefOverlay>;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision: number;
}): ReactElement | null {
  if (!refOverlay?.measure || !refOverlay.mFrom?.visible || !refOverlay.mTo?.visible) return null;
  const left = Math.min(
    Math.max(12, (refOverlay.mFrom.x + refOverlay.mTo.x) * 0.5 + 8),
    Math.max(12, viewport.width - 150),
  );
  const top = Math.min(
    Math.max(12, (refOverlay.mFrom.y + refOverlay.mTo.y) * 0.5 - 26),
    Math.max(12, viewport.height - 44),
  );
  return (
    <div
      className="hole-hover-chip"
      style={{ left, top, borderColor: '#ff8a3d' }}
      data-testid="hole-ref-offset-badge"
    >
      {formatLength(refOverlay.measure.distanceMm, displayUnit, { precision: displayPrecision })}
    </div>
  );
}

function SpacingBadgeAndHover({
  spacingOverlay,
  hover,
  viewport,
  displayUnit,
  displayPrecision,
}: {
  readonly spacingOverlay: ReturnType<typeof buildSpacingOverlay>;
  readonly hover: HoleHoverState | null;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision: number;
}): ReactElement {
  const chipLeft = hover
    ? Math.min(Math.max(12, hover.screenPx.x + 14), Math.max(12, viewport.width - 170))
    : 0;
  const chipTop = hover
    ? Math.min(Math.max(12, hover.screenPx.y - 34), Math.max(12, viewport.height - 44))
    : 0;
  return (
    <>
      {spacingOverlay ? (
        <div
          className="hole-hover-chip"
          style={{
            left: Math.min(
              Math.max(12, (spacingOverlay.s0.x + spacingOverlay.s1.x) * 0.5 + 8),
              Math.max(12, viewport.width - 150),
            ),
            top: Math.min(
              Math.max(12, (spacingOverlay.s0.y + spacingOverlay.s1.y) * 0.5 + 10),
              Math.max(12, viewport.height - 44),
            ),
            borderColor: spacingOverlay.overlap ? '#e5534b' : '#2ec4c6',
          }}
          data-testid="hole-spacing-dim-badge"
        >
          {formatLength(spacingOverlay.distanceMm, displayUnit, { precision: displayPrecision })}
        </div>
      ) : null}
      {hover ? (
        <div
          className="hole-hover-chip"
          style={{ left: chipLeft, top: chipTop }}
          data-testid="hole-hover-readout"
        >
          {formatHoleHoverReadout(hover.pt2dMm, displayUnit, displayPrecision)}
        </div>
      ) : null}
    </>
  );
}

/** SVG overlay for placed Hole turquoise rims, reference highlight/offset line, and hovered preview. */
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
  const refOverlay = buildRefOverlay(draft, camera, viewport);
  const spacingOverlay = buildSpacingOverlay(draft, camera, viewport);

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
        <RefOverlayGraphics refOverlay={refOverlay} />
        {spacingOverlay ? (
          <line
            data-testid="hole-spacing-dim-line"
            x1={spacingOverlay.s0.x}
            y1={spacingOverlay.s0.y}
            x2={spacingOverlay.s1.x}
            y2={spacingOverlay.s1.y}
            stroke={spacingOverlay.overlap ? '#e5534b' : '#2ec4c6'}
            strokeWidth={1.8}
            strokeDasharray="4 3"
          />
        ) : null}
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
      <RefOffsetBadge
        refOverlay={refOverlay}
        viewport={viewport}
        displayUnit={displayUnit}
        displayPrecision={displayPrecision}
      />
      <SpacingBadgeAndHover
        spacingOverlay={spacingOverlay}
        hover={hover}
        viewport={viewport}
        displayUnit={displayUnit}
        displayPrecision={displayPrecision}
      />
    </div>
  );
}
