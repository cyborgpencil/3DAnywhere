import type { ReactElement } from 'react';
import type { NodeId, Point2D, SketchNode, Vec2Mm } from '@3da/core';
import type { ProfileRegion } from '@3da/sketch';
import { regionToSvgPath } from './artworkShared';
import type { HatchSegmentMm } from './hatchTypes';
import './hatch.css';

export type HatchOverlayProps = {
  readonly width: number;
  readonly height: number;
  readonly sketch: SketchNode;
  readonly regions: readonly ProfileRegion[];
  readonly pickedRegionIds: readonly NodeId[];
  readonly hoveredRegionId: NodeId | null;
  readonly segments: readonly HatchSegmentMm[];
  readonly exceededCap: boolean;
  readonly toScreen: (ptMm: Vec2Mm) => Point2D;
};

function segmentsToSvgPath(
  segments: readonly HatchSegmentMm[],
  toScreen: (ptMm: Vec2Mm) => Point2D,
): string {
  const parts: string[] = [];
  for (const seg of segments) {
    const a = toScreen(seg.startMm);
    const b = toScreen(seg.endMm);
    parts.push(`M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${b.x.toFixed(1)} ${b.y.toFixed(1)}`);
  }
  return parts.join('');
}

/** Renders closed-region hover/pick highlights and live turquoise hatch preview lines. */
export function HatchOverlay(props: HatchOverlayProps): ReactElement {
  const { width, height, sketch, regions, pickedRegionIds, hoveredRegionId, segments, toScreen } =
    props;
  const pickedSet = new Set(pickedRegionIds);
  const previewPath =
    !props.exceededCap && segments.length > 0 ? segmentsToSvgPath(segments, toScreen) : '';

  return (
    <svg
      className="hatch-overlay"
      width={width}
      height={height}
      viewBox={`0 0 ${String(width)} ${String(height)}`}
      data-testid="hatch-overlay"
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
            data-testid={`hatch-region-${id}`}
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
          data-testid="hatch-preview-lines"
          data-segment-count={segments.length}
          d={previewPath}
          fill="none"
          stroke="#2ec4c6"
          strokeWidth={1.3}
          strokeOpacity={0.9}
        />
      ) : null}
    </svg>
  );
}
