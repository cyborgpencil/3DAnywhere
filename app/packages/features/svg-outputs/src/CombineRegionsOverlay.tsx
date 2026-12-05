import type { ReactElement } from 'react';
import type { NodeId, Point2D, SketchNode, Vec2Mm } from '@3da/core';
import type { ProfileRegion } from '@3da/sketch';
import { regionToSvgPath, ringToSvgPath } from './artworkShared';
import { computeRegionBadgeAnchorMm } from './combineRegionsMath';
import './hatch.css';

export type CombineRegionsOverlayProps = {
  readonly width: number;
  readonly height: number;
  readonly sketch: SketchNode;
  readonly regions: readonly ProfileRegion[];
  readonly pickedRegions: readonly ProfileRegion[];
  readonly hoveredRegionId: NodeId | null;
  readonly loops: readonly (readonly Vec2Mm[])[];
  readonly segmentCount: number;
  readonly exceededCap: boolean;
  readonly toScreen: (ptMm: Vec2Mm) => Point2D;
};

const BADGE_LIFT_PX = 26;

function CombineRegionBadges(props: {
  readonly sketch: SketchNode;
  readonly pickedRegions: readonly ProfileRegion[];
  readonly toScreen: (ptMm: Vec2Mm) => Point2D;
}): ReactElement {
  return (
    <>
      {props.pickedRegions.map((region, idx) => {
        const id = region.outer.id;
        const num = idx + 1;
        const anchorPx = props.toScreen(computeRegionBadgeAnchorMm(props.sketch, region));
        // Lifted above the anchor so it clears the sketch's own 'Profile N · closed' label.
        const posPx = { x: anchorPx.x, y: anchorPx.y - BADGE_LIFT_PX };
        return (
          <g
            key={`badge-${id}`}
            data-testid={`combine-region-badge-${String(num)}`}
            data-region-id={id}
            data-pick-order={num}
          >
            <circle
              cx={posPx.x}
              cy={posPx.y}
              r={9}
              fill="#111"
              stroke="#2ec4c6"
              strokeWidth={1.5}
            />
            <text
              x={posPx.x}
              y={posPx.y + 4}
              fill="#2ec4c6"
              fontSize={11}
              fontWeight={700}
              textAnchor="middle"
              fontFamily="Inter, system-ui, sans-serif"
            >
              {num}
            </text>
          </g>
        );
      })}
    </>
  );
}

/** Renders hovered/picked region highlights, numbered pick badges, and live Combine preview loops. */
export function CombineRegionsOverlay(props: CombineRegionsOverlayProps): ReactElement {
  const {
    width,
    height,
    sketch,
    regions,
    pickedRegions,
    hoveredRegionId,
    loops,
    segmentCount,
    exceededCap,
    toScreen,
  } = props;
  const pickOrderById = new Map<NodeId, number>(
    pickedRegions.map((region, idx) => [region.outer.id, idx + 1]),
  );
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
      data-testid="combine-regions-overlay"
      aria-hidden="true"
    >
      {regions.map((region) => {
        const id = region.outer.id;
        const pickOrder = pickOrderById.get(id) ?? 0;
        const picked = pickOrder > 0;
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
            data-testid={`combine-region-${id}`}
            data-picked={picked ? 'true' : 'false'}
            data-hovered={hovered ? 'true' : 'false'}
            data-pick-order={picked ? String(pickOrder) : undefined}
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
          data-testid="combine-regions-preview"
          data-loop-count={loops.length}
          data-segment-count={segmentCount}
          d={previewPath}
          fill="rgba(46, 196, 198, 0.2)"
          fillRule="evenodd"
          stroke="#2ec4c6"
          strokeWidth={2}
          strokeLinejoin="round"
        />
      ) : null}
      <CombineRegionBadges sketch={sketch} pickedRegions={pickedRegions} toScreen={toScreen} />
    </svg>
  );
}
