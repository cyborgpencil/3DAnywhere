import type { ReactElement } from 'react';
import type { Point2D } from '@3da/core';
import type { GridLineDescriptor, ViewportRect } from './canvasGeometry';
import { GhostFlatLayer, type RenderGhostFlatBody } from './GhostFlatLayer';
import { SketchImagesLayer, type RenderSketchImage } from './SketchImagesLayer';

export type RenderSpline = {
  readonly id: string;
  readonly pointsPx: readonly Point2D[];
  readonly construction?: boolean | undefined;
  readonly reference?: boolean | undefined;
  readonly referenceBroken?: boolean | undefined;
  readonly highlighted?: boolean | undefined;
  readonly blocked?: boolean | undefined;
  readonly layerColor?: string | undefined;
};

export type StrokeStyleItem = {
  readonly blocked?: boolean | undefined;
  readonly highlighted?: boolean | undefined;
  readonly construction?: boolean | undefined;
  readonly reference?: boolean | undefined;
  readonly referenceBroken?: boolean | undefined;
  readonly layerColor?: string | undefined;
};

export function appliedStrokeStyle(item: StrokeStyleItem) {
  const glowColor = item.blocked ? '#ff8a3d' : item.highlighted ? '#1fd1c1' : null;
  if (item.reference) {
    return {
      glowColor,
      glowOpacity: item.blocked ? 0.45 : 0.35,
      stroke: glowColor ?? (item.referenceBroken ? '#e3b341' : '#e9ecef'),
      strokeWidth: glowColor ? 2.6 : 1.8,
    };
  }
  return {
    glowColor,
    glowOpacity: item.blocked ? 0.45 : 0.35,
    stroke: glowColor ?? (item.construction ? '#8d939b' : (item.layerColor ?? '#dde5ec')),
    strokeWidth: glowColor ? 2.8 : item.construction ? 1.6 : 2.4,
  };
}

export function renderAppliedSplines(
  splines: readonly RenderSpline[] | undefined,
): ReactElement | null {
  if (!splines || splines.length === 0) return null;
  return (
    <>
      {splines.map((spline) => {
        if (spline.pointsPx.length < 2) return null;
        const d = spline.pointsPx
          .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
          .join(' ');
        const s = appliedStrokeStyle(spline);
        const dash = spline.reference ? '8 5' : spline.construction ? '6 5' : undefined;
        return (
          <g
            key={spline.id}
            data-entity-kind="spline"
            data-highlighted={spline.highlighted ? 'true' : undefined}
            data-blocked={spline.blocked ? 'true' : undefined}
            data-reference={spline.reference ? 'true' : undefined}
          >
            {s.glowColor ? (
              <path
                d={d}
                fill="none"
                stroke={s.glowColor}
                strokeWidth={7}
                strokeOpacity={s.glowOpacity}
              />
            ) : null}
            <path
              d={d}
              fill="none"
              stroke={s.stroke}
              strokeWidth={s.strokeWidth}
              strokeDasharray={dash}
            />
          </g>
        );
      })}
    </>
  );
}

export function renderSketchGridAndAxes(
  viewport: ViewportRect,
  originPx: Point2D,
  gridLines: readonly GridLineDescriptor[],
  tempGridLines?: readonly GridLineDescriptor[],
): ReactElement {
  const { width, height } = viewport;
  const hasTemp = Boolean(tempGridLines && tempGridLines.length > 0);
  const activeLines = hasTemp ? (tempGridLines ?? []) : gridLines;
  const majorColor = hasTemp ? '#4ea5b0' : '#5d6a76';
  const minorColor = hasTemp ? '#3b6e78' : '#3d454e';
  return (
    <g mask="url(#grid-fade)" data-testid={hasTemp ? 'sketch-temp-grid' : 'sketch-ground-grid'}>
      {activeLines.map((line, idx) =>
        line.axis === 'x' ? (
          <line
            key={`gx-${String(idx)}`}
            x1={line.posPx}
            y1={0}
            x2={line.posPx}
            y2={height}
            stroke={line.major ? majorColor : minorColor}
            strokeWidth={line.major ? 1.15 : line.mid ? 0.75 : 0.4}
          />
        ) : (
          <line
            key={`gy-${String(idx)}`}
            x1={0}
            y1={line.posPx}
            x2={width}
            y2={line.posPx}
            stroke={line.major ? majorColor : minorColor}
            strokeWidth={line.major ? 1.15 : line.mid ? 0.75 : 0.4}
          />
        ),
      )}
      <line
        x1={originPx.x}
        y1={originPx.y}
        x2={width}
        y2={originPx.y}
        stroke="#ff4d5e"
        strokeWidth={1.6}
        opacity={0.8}
      />
      <line
        x1={originPx.x}
        y1={originPx.y}
        x2={originPx.x}
        y2={0}
        stroke="#4be37a"
        strokeWidth={1.6}
        opacity={0.8}
      />
      <circle
        cx={originPx.x}
        cy={originPx.y}
        r={5}
        fill="none"
        stroke="#8d939b"
        strokeWidth={1.6}
      />
    </g>
  );
}

export function renderSketchUnderlays(input: {
  readonly viewport: ViewportRect;
  readonly originPx: Point2D;
  readonly gridLines: readonly GridLineDescriptor[];
  readonly tempGridLines?: readonly GridLineDescriptor[] | undefined;
  readonly images?: readonly RenderSketchImage[] | undefined;
  readonly ghostFlatBodies?: readonly RenderGhostFlatBody[] | undefined;
  readonly ghostFlatTransform?: string | undefined;
}): ReactElement {
  return (
    <>
      {renderSketchGridAndAxes(
        input.viewport,
        input.originPx,
        input.gridLines,
        input.tempGridLines,
      )}
      <SketchImagesLayer images={input.images} />
      <GhostFlatLayer bodies={input.ghostFlatBodies} transform={input.ghostFlatTransform} />
    </>
  );
}
