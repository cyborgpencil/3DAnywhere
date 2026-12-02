import type { ReactElement } from 'react';
import type { Point2D } from '@3da/core';

export type RenderBlockedDrag = {
  readonly nodePosPx: Point2D;
  readonly targetPosPx: Point2D;
};

/** Dashed line from blocked node to pointer target, ghost marker, and red cross. */
export function BlockedDragIndicator({
  blockedDrag,
  showNodeDot = false,
}: {
  readonly blockedDrag?: RenderBlockedDrag | null | undefined;
  readonly showNodeDot?: boolean | undefined;
}): ReactElement | null {
  if (!blockedDrag) {
    return null;
  }
  const { nodePosPx, targetPosPx } = blockedDrag;
  const mx = (nodePosPx.x + targetPosPx.x) / 2;
  const my = (nodePosPx.y + targetPosPx.y) / 2;
  const r = 7;
  const crossPath = `M${(mx - r).toFixed(1)} ${(my - r).toFixed(1)}L${(mx + r).toFixed(1)} ${(my + r).toFixed(1)}M${(mx + r).toFixed(1)} ${(my - r).toFixed(1)}L${(mx - r).toFixed(1)} ${(my + r).toFixed(1)}`;
  return (
    <g data-testid="blocked-drag-indicator">
      <line
        x1={nodePosPx.x}
        y1={nodePosPx.y}
        x2={targetPosPx.x}
        y2={targetPosPx.y}
        stroke="#8b939b"
        strokeWidth={1.6}
        strokeDasharray="5 5"
        data-testid="blocked-drag-line"
      />
      <circle
        cx={targetPosPx.x}
        cy={targetPosPx.y}
        r={7}
        fill="none"
        stroke="#8b939b"
        strokeWidth={1.8}
        strokeDasharray="3 3"
      />
      <path
        d={crossPath}
        stroke="#ff7b72"
        strokeWidth={2.4}
        strokeLinecap="round"
        data-testid="blocked-drag-cross"
      />
      {showNodeDot ? (
        <circle
          cx={nodePosPx.x}
          cy={nodePosPx.y}
          r={8}
          fill="#ff8a3d"
          stroke="#1b1e21"
          strokeWidth={2}
        />
      ) : null}
    </g>
  );
}
