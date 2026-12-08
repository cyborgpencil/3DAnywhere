import type { ReactElement } from 'react';
import { BlockedDragIndicator, type RenderBlockedDrag } from './BlockedDragIndicator';
import { buildRegionSvgPath } from './canvasGeometry';
import type { OpenEndBadgeOverlay } from './CanvasOverlays';
import { DimensionArrowDefs, DimensionLeaderGroup } from './DimensionLeaders';
import type { RenderProfileRegion, SketchSceneData } from './SketchCanvas';

export type OffAxisSketchOverlayProps = {
  readonly visible: boolean;
  readonly leaders: SketchSceneData['dimensionLeaders'];
  readonly closedRegionsPx?: readonly RenderProfileRegion[] | undefined;
  readonly openEndBadges: readonly OpenEndBadgeOverlay[];
  readonly snap: SketchSceneData['snap'];
  readonly blockedDrag?: RenderBlockedDrag | null | undefined;
  readonly nodeSizeScale: number;
};

/** Renders closed profile fills, dimension leaders, open-end rings, snap rings, and blocked-drag markers in 3D view. */
export function OffAxisSketchOverlay(props: OffAxisSketchOverlayProps): ReactElement | null {
  const hasRegions = Boolean(props.closedRegionsPx && props.closedRegionsPx.length > 0);
  const hasLeaders = Boolean(props.leaders && props.leaders.length > 0);
  const hasOpenEnds = props.openEndBadges.length > 0;
  const hasSnap = props.snap !== null;
  const hasBlocked = Boolean(props.blockedDrag);
  if (!props.visible || (!hasRegions && !hasLeaders && !hasOpenEnds && !hasSnap && !hasBlocked)) {
    return null;
  }
  return (
    <svg
      className="sketch-svg sketch-svg--world"
      data-testid="dimension-leaders-svg"
      aria-hidden="true"
    >
      {props.closedRegionsPx?.map((region) => (
        <path
          key={`off-axis-region-${region.id}`}
          data-testid={`off-axis-profile-region-${region.id}`}
          data-hovered={region.hovered ? 'true' : 'false'}
          data-hole-count={String(region.holesPx.length)}
          d={buildRegionSvgPath(region.outerPx, region.holesPx)}
          fill="#1fd1c1"
          fillOpacity={region.hovered ? 0.28 : 0.16}
          fillRule="evenodd"
        />
      ))}
      {hasLeaders ? (
        <>
          <DimensionArrowDefs />
          <DimensionLeaderGroup leaders={props.leaders ?? []} />
        </>
      ) : null}
      {props.openEndBadges.map((badge) => (
        <circle
          key={badge.id}
          cx={badge.posPx.x}
          cy={badge.posPx.y}
          r={14 * props.nodeSizeScale}
          fill="none"
          stroke="#ff9145"
          strokeWidth={2}
          strokeDasharray="4 3"
          data-testid="open-end-ring"
        />
      ))}
      {props.snap ? (
        <circle
          cx={props.snap.posPx.x}
          cy={props.snap.posPx.y}
          r={15}
          fill="none"
          stroke="#5cf07c"
          strokeWidth={2}
          data-testid="snap-ring"
        />
      ) : null}
      <BlockedDragIndicator blockedDrag={props.blockedDrag} showNodeDot />
    </svg>
  );
}
