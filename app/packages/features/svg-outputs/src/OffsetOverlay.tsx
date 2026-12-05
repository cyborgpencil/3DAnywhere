import type { ReactElement } from 'react';
import type { NodeId, Point2D, SketchNode, Vec2Mm } from '@3da/core';
import type { ProfileRegion } from '@3da/sketch';
import { regionToSvgPath, ringToSvgPath } from './artworkShared';
import './hatch.css';

export type OffsetOverlayProps = {
  readonly width: number;
  readonly height: number;
  readonly sketch: SketchNode;
  readonly regions: readonly ProfileRegion[];
  readonly pickedRegionIds: readonly NodeId[];
  readonly hoveredRegionId: NodeId | null;
  readonly loops: readonly (readonly Vec2Mm[])[];
  readonly segmentCount: number;
  readonly exceededCap: boolean;
  readonly toScreen: (ptMm: Vec2Mm) => Point2D;
};

/** Renders closed-region hover/pick highlights and live turquoise offset preview loops. */
export function OffsetOverlay(props: OffsetOverlayProps): ReactElement {
  const {
    width,
    height,
    sketch,
    regions,
    pickedRegionIds,
    hoveredRegionId,
    loops,
    segmentCount,
    exceededCap,
    toScreen,
  } = props;
  const pickedSet = new Set(pickedRegionIds);
  const previewPath =
    !exceededCap && loops.length > 0
      ? loops.map((loop) => ringToSvgPath(loop, toScreen)).join(' ')
      : '';

  return (
    <svg
      className="hatch-overlay"
      width={width}
      height={height}
      viewBox={`0 0 ${String(width)} ${String(height)}`}
      data-testid="offset-overlay"
      aria-hidden="true"
    >
      {regions.map((region) => {
        const id = region.outer.id;
        const picked = pickedSet.has(id);
        const hovered = hoveredRegionId === id;
        const fill = hovered
          ? 'rgba(46, 196, 198, 0.18)'
          : picked
            ? 'rgba(46, 196, 198, 0.08)'
            : 'transparent';
        const stroke = hovered || picked ? '#2ec4c6' : 'none';
        return (
          <path
            key={id}
            data-testid={`offset-region-${id}`}
            data-picked={picked ? 'true' : 'false'}
            data-hovered={hovered ? 'true' : 'false'}
            d={regionToSvgPath(sketch, region, toScreen)}
            fill={fill}
            fillRule="evenodd"
            stroke={stroke}
            strokeWidth={hovered ? 2 : 1.5}
          />
        );
      })}
      {previewPath !== '' ? (
        <path
          data-testid="offset-preview"
          data-loop-count={loops.length}
          data-segment-count={segmentCount}
          d={previewPath}
          fill="none"
          stroke="#2ec4c6"
          strokeWidth={2.2}
          strokeLinejoin="round"
        />
      ) : null}
    </svg>
  );
}
