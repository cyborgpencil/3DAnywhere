import type { ReactElement } from 'react';
import type { PreviewTone } from '@3da/core';
import { buildArcSvgPath } from './canvasGeometry';
import type { RenderArc, RenderCircle, RenderLine, RenderPoint } from './SketchCanvas';

function previewStrokeProps(tone?: PreviewTone) {
  if (tone === 'remove') {
    return { stroke: '#fb923c', strokeWidth: 3.2, glow: true, dataTrim: 'remove' as const };
  }
  if (tone === 'extend') {
    return { stroke: '#1fd1c1', strokeWidth: 2.6, glow: false, dataTrim: 'extend' as const };
  }
  if (tone === 'muted') {
    return { stroke: '#8b939b', strokeWidth: 1.4, glow: false, dataTrim: undefined };
  }
  return { stroke: '#1fd1c1', strokeWidth: 2.4, glow: false, dataTrim: undefined };
}

function renderPreviewLineItem(line: RenderLine): ReactElement {
  const ps = previewStrokeProps(line.tone);
  return (
    <g key={line.id} data-trim-preview={ps.dataTrim}>
      {ps.glow ? (
        <line
          x1={line.startPx.x}
          y1={line.startPx.y}
          x2={line.endPx.x}
          y2={line.endPx.y}
          stroke={ps.stroke}
          strokeWidth={7}
          strokeOpacity={0.24}
        />
      ) : null}
      <line
        x1={line.startPx.x}
        y1={line.startPx.y}
        x2={line.endPx.x}
        y2={line.endPx.y}
        stroke={ps.stroke}
        strokeWidth={ps.strokeWidth}
        strokeDasharray={line.dashed || line.construction ? '8 5' : undefined}
      />
    </g>
  );
}

function renderPreviewCircleItem(circle: RenderCircle): ReactElement {
  const ps = previewStrokeProps(circle.tone);
  return (
    <g key={circle.id} data-trim-preview={ps.dataTrim}>
      {ps.glow ? (
        <circle
          cx={circle.centerPx.x}
          cy={circle.centerPx.y}
          r={circle.radiusPx}
          fill="none"
          stroke={ps.stroke}
          strokeWidth={7}
          strokeOpacity={0.24}
        />
      ) : null}
      <circle
        cx={circle.centerPx.x}
        cy={circle.centerPx.y}
        r={circle.radiusPx}
        fill="none"
        stroke={ps.stroke}
        strokeWidth={ps.strokeWidth}
        strokeDasharray={circle.dashed ? '8 5' : undefined}
      />
    </g>
  );
}

function renderPreviewArcItem(arc: RenderArc): ReactElement {
  const ps = previewStrokeProps(arc.tone);
  const d = buildArcSvgPath(arc.startPx, arc.endPx, arc.radiusPx, arc.sweepDeg, arc.ccw);
  return (
    <g key={arc.id} data-trim-preview={ps.dataTrim}>
      {ps.glow ? (
        <path d={d} fill="none" stroke={ps.stroke} strokeWidth={7} strokeOpacity={0.24} />
      ) : null}
      <path
        d={d}
        fill="none"
        stroke={ps.stroke}
        strokeWidth={ps.strokeWidth}
        strokeDasharray={arc.dashed ? '8 5' : undefined}
      />
    </g>
  );
}

/** Renders active tool preview segments, circles, and arcs with tone highlighting. */
export function renderPreviewGeometry(props: {
  readonly previewLines: readonly RenderLine[];
  readonly previewCircles: readonly RenderCircle[];
  readonly previewArcs: readonly RenderArc[];
}): ReactElement {
  return (
    <>
      {props.previewLines.map(renderPreviewLineItem)}
      {props.previewCircles.map(renderPreviewCircleItem)}
      {props.previewArcs.map(renderPreviewArcItem)}
    </>
  );
}

/** Renders active tool preview points (including grey Trim crossing cut dots). */
export function renderPreviewPoints(
  previewPoints: readonly RenderPoint[],
  nodeScale: number,
): ReactElement {
  return (
    <>
      {previewPoints.map((pt) =>
        pt.tone === 'muted' ? (
          <circle
            key={pt.id}
            data-trim-cut="true"
            cx={pt.posPx.x}
            cy={pt.posPx.y}
            r={3.8 * nodeScale}
            fill="#b5bcc4"
            stroke="#181a1d"
            strokeWidth={1.5}
          />
        ) : pt.tone === 'remove' ? (
          <g key={pt.id} data-spline-handle="true">
            <circle
              cx={pt.posPx.x}
              cy={pt.posPx.y}
              r={8 * nodeScale}
              fill="#fb923c"
              fillOpacity={0.2}
            />
            <circle
              cx={pt.posPx.x}
              cy={pt.posPx.y}
              r={4.6 * nodeScale}
              fill="#fb923c"
              stroke="#0b0d0f"
              strokeWidth={1.8}
            />
          </g>
        ) : (
          <g key={pt.id}>
            <circle
              cx={pt.posPx.x}
              cy={pt.posPx.y}
              r={9 * nodeScale}
              fill="#1fd1c1"
              fillOpacity={0.18}
            />
            <circle
              cx={pt.posPx.x}
              cy={pt.posPx.y}
              r={5.5 * nodeScale}
              fill="#1fd1c1"
              stroke="#0b0d0f"
              strokeWidth={2}
            />
          </g>
        ),
      )}
    </>
  );
}
