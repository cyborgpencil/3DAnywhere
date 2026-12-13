import { useRef, type PointerEvent as ReactPointerEvent, type ReactElement } from 'react';
import {
  acquireGizmoCameraLock,
  formatLength,
  type CameraState,
  type DisplayUnit,
  type Vec2Mm,
  type Vec3Mm,
} from '@3da/core';
import {
  computeReferenceMeasureSegment,
  face2DToWorldPoint,
  layoutHoleCallouts,
  sampleFaceCircleWorld,
  type HoleCalloutInput,
  type HoleDraft,
  type HoleFacePlane,
  type HoleReferenceSpec,
} from '../../../features/hole/src/index';
import { getLoadedWorldView } from '../world/worldViewLoader';
import { formatHoleHoverReadout } from './holeHoverReadout';

export type HoleHoverState = {
  readonly screenPx: { readonly x: number; readonly y: number };
  readonly pt2dMm: Vec2Mm;
  readonly plane: HoleFacePlane;
  readonly targetBboxMm?: { readonly min: Vec3Mm; readonly max: Vec3Mm } | undefined;
  readonly faceLabel?: string | undefined;
};

export type HoleCanvasOverlayProps = {
  readonly draft: HoleDraft;
  readonly hover: HoleHoverState | null;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision: number;
  readonly ghostCount?: number | undefined;
  readonly onDragPoint?:
    | ((
        index: number,
        pointPx: { readonly x: number; readonly y: number },
        bypassSnap: boolean,
      ) => void)
    | undefined;
};

type ProjectedPt = { readonly x: number; readonly y: number; readonly visible: boolean };

type RefOverlayData = {
  readonly a: ProjectedPt;
  readonly b: ProjectedPt | null;
  readonly measure: ReturnType<typeof computeReferenceMeasureSegment> | null;
  readonly mFrom: ProjectedPt | null;
  readonly mTo: ProjectedPt | null;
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
): ProjectedPt | null {
  const worldView = getLoadedWorldView();
  if (!worldView) return null;
  return worldView.projectWorldToScreen(face2DToWorldPoint(plane, pt2d), camera, viewport);
}

function buildSingleRefOverlay(
  ref: HoleReferenceSpec | null | undefined,
  plane: HoleFacePlane | null,
  activePt: Vec2Mm | undefined,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
): RefOverlayData | null {
  if (!ref || !plane) return null;
  const worldView = getLoadedWorldView();
  if (!worldView) return null;
  const a = worldView.projectWorldToScreen(ref.anchorWorldMm, camera, viewport);
  const b = ref.endWorldMm
    ? worldView.projectWorldToScreen(ref.endWorldMm, camera, viewport)
    : null;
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
  color,
  testId,
}: {
  readonly refOverlay: RefOverlayData | null;
  readonly color: string;
  readonly testId: string;
}): ReactElement | null {
  if (!refOverlay || !refOverlay.a.visible) return null;
  return (
    <g data-testid={testId}>
      {refOverlay.b && refOverlay.b.visible ? (
        <line
          x1={refOverlay.a.x}
          y1={refOverlay.a.y}
          x2={refOverlay.b.x}
          y2={refOverlay.b.y}
          stroke={color}
          strokeWidth={3.2}
          strokeLinecap="round"
        />
      ) : (
        <circle
          cx={refOverlay.a.x}
          cy={refOverlay.a.y}
          r={5.5}
          fill={color}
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
          stroke={color}
          strokeWidth={1.8}
          strokeDasharray="4 3"
        />
      ) : null}
    </g>
  );
}

function HoleDragHandle({
  index,
  pt,
  scr,
  overlayRef,
  onDragPoint,
}: {
  readonly index: number;
  readonly pt: Vec2Mm;
  readonly scr: ProjectedPt;
  readonly overlayRef: { readonly current: HTMLDivElement | null };
  readonly onDragPoint?: HoleCanvasOverlayProps['onDragPoint'];
}): ReactElement {
  return (
    <div
      className="hole-drag-handle"
      data-testid={`hole-drag-handle-${String(index)}`}
      data-gizmo-handle="true"
      role="slider"
      aria-label={`Move hole ${String(index + 1)}`}
      aria-valuetext={`${pt.x.toFixed(1)}, ${pt.y.toFixed(1)}`}
      style={{
        position: 'absolute',
        left: scr.x - 14,
        top: scr.y - 14,
        width: 28,
        height: 28,
        borderRadius: '50%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        touchAction: 'none',
      }}
      onPointerDown={(e: ReactPointerEvent<HTMLDivElement>) => {
        if (!onDragPoint || e.button === 2 || e.button === 1) return;
        e.stopPropagation();
        const targetEl = e.currentTarget;
        const unlockCamera = acquireGizmoCameraLock();
        if ('pointerId' in e && typeof targetEl.setPointerCapture === 'function') {
          try {
            targetEl.setPointerCapture(e.pointerId);
          } catch {
            // synthetic pointer events lack active capture
          }
        }
        const toCanvasPx = (ev: PointerEvent) => {
          const rect = overlayRef.current?.getBoundingClientRect();
          return rect
            ? { x: ev.clientX - rect.left, y: ev.clientY - rect.top }
            : { x: ev.clientX, y: ev.clientY };
        };
        const onMove = (ev: PointerEvent) => {
          onDragPoint(index, toCanvasPx(ev), ev.ctrlKey);
        };
        const finish = () => {
          unlockCamera();
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', finish);
          window.removeEventListener('pointercancel', finish);
          window.removeEventListener('blur', finish);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', finish);
        window.addEventListener('pointercancel', finish);
        window.addEventListener('blur', finish);
      }}
    >
      <span
        style={{
          width: 9,
          height: 9,
          borderRadius: '50%',
          background: '#ffffff',
          border: '2px solid #2ec4c6',
          boxShadow: '0 1px 4px rgba(0,0,0,0.6)',
        }}
      />
    </div>
  );
}

function PlacedDragHandles({
  draft,
  camera,
  viewport,
  overlayRef,
  onDragPoint,
}: {
  readonly draft: HoleDraft;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly overlayRef: { readonly current: HTMLDivElement | null };
  readonly onDragPoint?: HoleCanvasOverlayProps['onDragPoint'];
}): ReactElement | null {
  if (!draft.facePlane || draft.pointsMm.length === 0 || draft.referencePicking) return null;
  const plane = draft.facePlane;
  return (
    <>
      {draft.pointsMm.map((pt, index) => {
        const scr = project2dToScreen(plane, pt, camera, viewport);
        if (!scr || !scr.visible) return null;
        return (
          <HoleDragHandle
            key={index}
            index={index}
            pt={pt}
            scr={scr}
            overlayRef={overlayRef}
            onDragPoint={onDragPoint}
          />
        );
      })}
    </>
  );
}

function computeOverlayBadges(args: {
  readonly draft: HoleDraft;
  readonly hover: HoleHoverState | null;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
}) {
  const { draft, hover, camera, viewport } = args;
  const radius = Math.max(0.25, draft.diameterMm / 2);
  const facePlane = draft.facePlane;
  const placedPolys = facePlane
    ? draft.pointsMm
        .map((pt, index) => ({
          key: index,
          points: circlePolygonPoints(facePlane, pt, radius, camera, viewport),
        }))
        .filter((item) => item.points !== '')
    : [];
  const hoverPoly = hover
    ? circlePolygonPoints(hover.plane, hover.pt2dMm, radius, camera, viewport)
    : '';
  const activePt = draft.pointsMm[draft.pointsMm.length - 1];
  const refOverlay = buildSingleRefOverlay(draft.reference, facePlane, activePt, camera, viewport);
  const ref2Overlay = buildSingleRefOverlay(
    draft.reference2,
    facePlane,
    activePt,
    camera,
    viewport,
  );
  const spacingOverlay = buildSpacingOverlay(draft, camera, viewport);
  const inputs: HoleCalloutInput[] = [];
  if (refOverlay?.measure && refOverlay.mFrom?.visible && refOverlay.mTo?.visible) {
    inputs.push({
      id: 'ref1',
      x: (refOverlay.mFrom.x + refOverlay.mTo.x) * 0.5 + 8,
      y: (refOverlay.mFrom.y + refOverlay.mTo.y) * 0.5 - 26,
      width: 112,
      height: 26,
    });
  }
  if (ref2Overlay?.measure && ref2Overlay.mFrom?.visible && ref2Overlay.mTo?.visible) {
    inputs.push({
      id: 'ref2',
      x: (ref2Overlay.mFrom.x + ref2Overlay.mTo.x) * 0.5 - 118,
      y: (ref2Overlay.mFrom.y + ref2Overlay.mTo.y) * 0.5 - 26,
      width: 112,
      height: 26,
    });
  }
  if (spacingOverlay) {
    inputs.push({
      id: 'spacing',
      x: (spacingOverlay.s0.x + spacingOverlay.s1.x) * 0.5 + 8,
      y: (spacingOverlay.s0.y + spacingOverlay.s1.y) * 0.5 + 10,
      width: 112,
      height: 26,
    });
  }
  if (hover) {
    inputs.push({
      id: 'hover',
      x: hover.screenPx.x + 14,
      y: hover.screenPx.y - 34,
      width: 152,
      height: 26,
    });
  }
  return {
    placedPolys,
    hoverPoly,
    refOverlay,
    ref2Overlay,
    spacingOverlay,
    badgeLayout: layoutHoleCallouts(inputs, viewport),
  };
}

function OverlayBadgesLayer({
  overlay,
  draft,
  hover,
  displayUnit,
  displayPrecision,
}: {
  readonly overlay: ReturnType<typeof computeOverlayBadges>;
  readonly draft: HoleDraft;
  readonly hover: HoleHoverState | null;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision: number;
}): ReactElement {
  const { refOverlay, ref2Overlay, spacingOverlay, badgeLayout } = overlay;
  const r1Pos = badgeLayout['ref1'];
  const r2Pos = badgeLayout['ref2'];
  const spPos = badgeLayout['spacing'];
  const hovPos = badgeLayout['hover'];
  return (
    <>
      {refOverlay?.measure && r1Pos ? (
        <div
          className="hole-hover-chip"
          style={{ left: r1Pos.left, top: r1Pos.top, borderColor: '#ff8a3d' }}
          data-testid="hole-ref-offset-badge"
        >
          {formatLength(refOverlay.measure.distanceMm, displayUnit, {
            precision: displayPrecision,
          })}
        </div>
      ) : null}
      {ref2Overlay?.measure && r2Pos ? (
        <div
          className="hole-hover-chip"
          style={{ left: r2Pos.left, top: r2Pos.top, borderColor: '#6ee7b7' }}
          data-testid="hole-ref2-offset-badge"
        >
          {formatLength(ref2Overlay.measure.distanceMm, displayUnit, {
            precision: displayPrecision,
          })}
        </div>
      ) : null}
      {spacingOverlay && spPos ? (
        <div
          className="hole-hover-chip"
          style={{
            left: spPos.left,
            top: spPos.top,
            borderColor: spacingOverlay.overlap ? '#e5534b' : '#2ec4c6',
          }}
          data-testid="hole-spacing-dim-badge"
        >
          {formatLength(spacingOverlay.distanceMm, displayUnit, { precision: displayPrecision })}
        </div>
      ) : null}
      {hover && hovPos ? (
        <div
          className="hole-hover-chip"
          style={{ left: hovPos.left, top: hovPos.top }}
          data-testid="hole-hover-readout"
        >
          {formatHoleHoverReadout(hover.pt2dMm, displayUnit, displayPrecision)}
        </div>
      ) : null}
      {draft.pointsMm.length < 0 ? null : null}
    </>
  );
}

/** SVG overlay for placed Hole rims, drag handles, ref highlights/offset lines, hover preview & non-overlapping callouts. */
export function HoleCanvasOverlay(props: HoleCanvasOverlayProps): ReactElement | null {
  const { draft, hover, camera, viewport, displayUnit, displayPrecision, ghostCount, onDragPoint } =
    props;
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const overlay = computeOverlayBadges({ draft, hover, camera, viewport });
  const activePlane = draft.facePlane ?? hover?.plane ?? null;
  const normalAttr = activePlane
    ? `${activePlane.normal.x.toFixed(4)},${activePlane.normal.y.toFixed(4)},${activePlane.normal.z.toFixed(4)}`
    : '';

  return (
    <div
      ref={overlayRef}
      className="hole-overlay"
      data-testid="hole-canvas-overlay"
      data-hole-normal={normalAttr}
      data-ghost-count={String(
        ghostCount ?? (hover || draft.pointsMm.length > 0 ? Math.max(1, draft.pointsMm.length) : 0),
      )}
    >
      <svg width={viewport.width} height={viewport.height}>
        {overlay.placedPolys.map((item) => (
          <polygon
            key={item.key}
            points={item.points}
            fill="rgba(46, 196, 198, 0.2)"
            stroke="#2ec4c6"
            strokeWidth={2}
            strokeLinejoin="round"
          />
        ))}
        <RefOverlayGraphics
          refOverlay={overlay.refOverlay}
          color="#ff8a3d"
          testId="hole-ref-highlight"
        />
        <RefOverlayGraphics
          refOverlay={overlay.ref2Overlay}
          color="#6ee7b7"
          testId="hole-ref2-highlight"
        />
        {overlay.spacingOverlay ? (
          <line
            data-testid="hole-spacing-dim-line"
            x1={overlay.spacingOverlay.s0.x}
            y1={overlay.spacingOverlay.s0.y}
            x2={overlay.spacingOverlay.s1.x}
            y2={overlay.spacingOverlay.s1.y}
            stroke={overlay.spacingOverlay.overlap ? '#e5534b' : '#2ec4c6'}
            strokeWidth={1.8}
            strokeDasharray="4 3"
          />
        ) : null}
        {overlay.hoverPoly !== '' ? (
          <polygon
            points={overlay.hoverPoly}
            fill="rgba(46, 196, 198, 0.25)"
            stroke="#dffafa"
            strokeWidth={1.8}
            strokeDasharray="3 3"
            strokeLinejoin="round"
          />
        ) : null}
      </svg>
      <PlacedDragHandles
        draft={draft}
        camera={camera}
        viewport={viewport}
        overlayRef={overlayRef}
        onDragPoint={onDragPoint}
      />
      <OverlayBadgesLayer
        overlay={overlay}
        draft={draft}
        hover={hover}
        displayUnit={displayUnit}
        displayPrecision={displayPrecision}
      />
    </div>
  );
}
