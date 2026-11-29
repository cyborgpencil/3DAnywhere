import type { ReactElement } from 'react';
import type { Point2D } from '@3da/core';
import { buildArcSvgPath } from './canvasGeometry';

export type DimensionStyleKind = 'lock' | 'free' | 'ref' | 'live' | 'on' | 'bad';

export type RenderDimensionLeader =
  | {
      readonly id: string;
      readonly kind: 'linear';
      readonly style: DimensionStyleKind;
      readonly ext1StartPx: Point2D;
      readonly ext1EndPx: Point2D;
      readonly ext2StartPx: Point2D;
      readonly ext2EndPx: Point2D;
      readonly lineStartPx: Point2D;
      readonly lineEndPx: Point2D;
    }
  | {
      readonly id: string;
      readonly kind: 'diameter';
      readonly style: DimensionStyleKind;
      readonly rimAPx: Point2D;
      readonly rimBPx: Point2D;
      readonly leaderEndPx: Point2D;
    }
  | {
      readonly id: string;
      readonly kind: 'radius';
      readonly style: DimensionStyleKind;
      readonly centerPx: Point2D;
      readonly rimPx: Point2D;
    }
  | {
      readonly id: string;
      readonly kind: 'arc-angle';
      readonly style: DimensionStyleKind;
      readonly centerPx: Point2D;
      readonly ray1EndPx: Point2D;
      readonly ray2EndPx: Point2D;
      readonly arcStartPx: Point2D;
      readonly arcEndPx: Point2D;
      readonly arcRadiusPx: number;
      readonly sweepDeg: number;
      readonly ccw: boolean;
    };

const STYLE_COLORS: Readonly<Record<DimensionStyleKind, string>> = {
  lock: '#ff9145',
  free: '#8d939b',
  ref: '#6a7078',
  live: '#1fd1c1',
  on: '#1fd1c1',
  bad: '#ff9145',
};

const DASHED_STYLES = new Set<DimensionStyleKind>(['free', 'ref', 'live', 'bad']);

/** SVG arrowhead marker definitions matching design/dimensions/mockups/dims.py. */
export function DimensionArrowDefs(): ReactElement {
  return (
    <>
      {(Object.entries(STYLE_COLORS) as readonly [DimensionStyleKind, string][]).map(
        ([key, color]) => (
          <marker
            key={key}
            id={`dim-arrow-${key}`}
            viewBox="0 0 10 10"
            refX={9}
            refY={5}
            markerWidth={7}
            markerHeight={7}
            orient="auto-start-reverse"
          >
            <path d="M0 1L10 5L0 9z" fill={color} />
          </marker>
        ),
      )}
    </>
  );
}

function renderLinearLeader(
  item: Extract<RenderDimensionLeader, { readonly kind: 'linear' }>,
  color: string,
  dash: string | undefined,
  marker: string,
): ReactElement {
  return (
    <g key={item.id}>
      <line
        x1={item.ext1StartPx.x}
        y1={item.ext1StartPx.y}
        x2={item.ext1EndPx.x}
        y2={item.ext1EndPx.y}
        stroke={color}
        strokeWidth={1}
        opacity={0.8}
      />
      <line
        x1={item.ext2StartPx.x}
        y1={item.ext2StartPx.y}
        x2={item.ext2EndPx.x}
        y2={item.ext2EndPx.y}
        stroke={color}
        strokeWidth={1}
        opacity={0.8}
      />
      <line
        x1={item.lineStartPx.x}
        y1={item.lineStartPx.y}
        x2={item.lineEndPx.x}
        y2={item.lineEndPx.y}
        stroke={color}
        strokeWidth={1.3}
        strokeDasharray={dash}
        markerStart={marker}
        markerEnd={marker}
      />
    </g>
  );
}

function renderSingleLeader(item: RenderDimensionLeader): ReactElement {
  const color = STYLE_COLORS[item.style];
  const dash = DASHED_STYLES.has(item.style) ? '5 4' : undefined;
  const marker = `url(#dim-arrow-${item.style})`;

  if (item.kind === 'linear') {
    return renderLinearLeader(item, color, dash, marker);
  }
  if (item.kind === 'diameter') {
    return (
      <g key={item.id}>
        <line
          x1={item.rimAPx.x}
          y1={item.rimAPx.y}
          x2={item.rimBPx.x}
          y2={item.rimBPx.y}
          stroke={color}
          strokeWidth={1.3}
          strokeDasharray={dash}
          markerStart={marker}
          markerEnd={marker}
        />
        <line
          x1={item.rimBPx.x}
          y1={item.rimBPx.y}
          x2={item.leaderEndPx.x}
          y2={item.leaderEndPx.y}
          stroke={color}
          strokeWidth={1.3}
          strokeDasharray={dash}
        />
      </g>
    );
  }
  if (item.kind === 'radius') {
    return (
      <line
        key={item.id}
        x1={item.centerPx.x}
        y1={item.centerPx.y}
        x2={item.rimPx.x}
        y2={item.rimPx.y}
        stroke={color}
        strokeWidth={1.3}
        strokeDasharray={dash}
        markerEnd={marker}
      />
    );
  }
  return renderArcAngleLeader(item, color, dash, marker);
}

function renderArcAngleLeader(
  item: Extract<RenderDimensionLeader, { readonly kind: 'arc-angle' }>,
  color: string,
  dash: string | undefined,
  marker: string,
): ReactElement {
  return (
    <g key={item.id}>
      <line
        x1={item.centerPx.x}
        y1={item.centerPx.y}
        x2={item.ray1EndPx.x}
        y2={item.ray1EndPx.y}
        stroke={color}
        strokeWidth={1}
        strokeDasharray="3 3"
      />
      <line
        x1={item.centerPx.x}
        y1={item.centerPx.y}
        x2={item.ray2EndPx.x}
        y2={item.ray2EndPx.y}
        stroke={color}
        strokeWidth={1}
        strokeDasharray="3 3"
      />
      <path
        d={buildArcSvgPath(
          item.arcStartPx,
          item.arcEndPx,
          item.arcRadiusPx,
          item.sweepDeg,
          item.ccw,
        )}
        fill="none"
        stroke={color}
        strokeWidth={1.3}
        strokeDasharray={dash}
        markerStart={marker}
        markerEnd={marker}
      />
    </g>
  );
}

/** Renders SVG dimension extension lines, leaders, and arrows in the sketch canvas. */
export function DimensionLeaderGroup({
  leaders,
}: {
  readonly leaders: readonly RenderDimensionLeader[];
}): ReactElement {
  return <g data-testid="dimension-leaders">{leaders.map(renderSingleLeader)}</g>;
}
