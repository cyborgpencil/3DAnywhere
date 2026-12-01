import type { ReactElement } from 'react';
import type { OpenEndBadgeOverlay } from './CanvasOverlays';
import { DimensionArrowDefs, DimensionLeaderGroup } from './DimensionLeaders';
import type { SketchSceneData } from './SketchCanvas';

export type OffAxisSketchOverlayProps = {
  readonly visible: boolean;
  readonly leaders: SketchSceneData['dimensionLeaders'];
  readonly openEndBadges: readonly OpenEndBadgeOverlay[];
  readonly snap: SketchSceneData['snap'];
  readonly nodeSizeScale: number;
};

/** Renders dimension leaders, open-end rings, and snap rings in the off-axis 3D view. */
export function OffAxisSketchOverlay(props: OffAxisSketchOverlayProps): ReactElement | null {
  const hasLeaders = Boolean(props.leaders && props.leaders.length > 0);
  const hasOpenEnds = props.openEndBadges.length > 0;
  const hasSnap = props.snap !== null;
  if (!props.visible || (!hasLeaders && !hasOpenEnds && !hasSnap)) {
    return null;
  }
  return (
    <svg className="sketch-svg" data-testid="dimension-leaders-svg" aria-hidden="true">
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
    </svg>
  );
}
