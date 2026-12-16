import type { ReactElement } from 'react';
import type { Point2D } from '@3da/core';
import type { GridLineDescriptor, ViewportRect } from './canvasGeometry';
import { GhostFlatLayer, type RenderGhostFlatBody } from './GhostFlatLayer';
import { SketchImagesLayer, type RenderSketchImage } from './SketchImagesLayer';

export type RenderSketchArtboard = {
  readonly id: string;
  readonly name: string;
  readonly xPx: number;
  readonly yPx: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly backgroundKind: 'white' | 'grid' | 'transparent' | 'color';
  readonly backgroundHex?: string | undefined;
  readonly active: boolean;
  readonly locked: boolean;
};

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

function renderSketchArtboards(
  artboards: readonly RenderSketchArtboard[] | undefined,
): ReactElement | null {
  if (!artboards || artboards.length === 0) return null;
  return (
    <g data-testid="sketch-artboards">
      {artboards.map((board) => {
        const fill =
          board.backgroundKind === 'white'
            ? '#f4f6f8'
            : board.backgroundKind === 'grid'
              ? '#242b33'
              : board.backgroundKind === 'color'
                ? (board.backgroundHex ?? '#262c34')
                : 'none';
        const fillOpacity =
          board.backgroundKind === 'transparent'
            ? 0
            : board.backgroundKind === 'white'
              ? 0.08
              : 0.22;
        const stroke = board.locked ? '#ff8a3d' : board.active ? '#2ec4c6' : '#8b939b';
        return (
          <g
            key={board.id}
            data-testid={`sketch-artboard-${board.id}`}
            data-active={board.active ? 'true' : 'false'}
            data-bg={board.backgroundKind}
            data-locked={board.locked ? 'true' : 'false'}
            pointerEvents="none"
          >
            <rect
              x={board.xPx}
              y={board.yPx}
              width={board.widthPx}
              height={board.heightPx}
              fill={fill}
              fillOpacity={fillOpacity}
              stroke={stroke}
              strokeWidth={board.active ? 1.8 : 1.1}
              strokeDasharray={board.locked ? '6 4' : undefined}
            />
            <text x={board.xPx + 6} y={board.yPx - 6} fill={stroke} fontSize={11} fontWeight={600}>
              {board.name}
            </text>
          </g>
        );
      })}
    </g>
  );
}

export function renderSketchUnderlays(input: {
  readonly viewport: ViewportRect;
  readonly originPx: Point2D;
  readonly gridLines: readonly GridLineDescriptor[];
  readonly tempGridLines?: readonly GridLineDescriptor[] | undefined;
  readonly artboards?: readonly RenderSketchArtboard[] | undefined;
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
      {renderSketchArtboards(input.artboards)}
      <SketchImagesLayer images={input.images} />
      <GhostFlatLayer bodies={input.ghostFlatBodies} transform={input.ghostFlatTransform} />
    </>
  );
}
