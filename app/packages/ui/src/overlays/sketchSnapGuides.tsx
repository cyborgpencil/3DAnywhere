import type { ReactElement } from 'react';
import type { Point2D, SnapResult } from '@3da/core';

export type ProjectedCrossSection2D = {
  readonly shape: 'circle' | 'rect';
  readonly centerPx: Point2D;
  readonly topPx: Point2D;
  readonly rightPx: Point2D;
  readonly bottomPx: Point2D;
  readonly leftPx: Point2D;
};

export type SketchSnapRenderData = {
  readonly posPx: Point2D;
  readonly result: SnapResult;
  readonly crossSectionPx?: ProjectedCrossSection2D | undefined;
};

/** Renders the green snap ring plus invisible cyan cross-section guides when active in 2D Sketch. */
export function renderSketchSnapOverlay(snap: SketchSnapRenderData | null): ReactElement | null {
  if (!snap) return null;
  const cs = snap.crossSectionPx;
  const { x, y } = snap.posPx;
  return (
    <g
      data-testid="sketch-snap-overlay"
      data-snap-kind={snap.result.kind}
      data-snap-label={snap.result.label ?? ''}
      data-snap-quadrant={snap.result.quadrant ?? ''}
      data-snap-shape={cs?.shape ?? ''}
    >
      {cs ? (
        <g opacity={0.88} data-testid="sketch-cross-section-guide" data-snap-shape={cs.shape}>
          <line
            x1={cs.leftPx.x}
            y1={cs.leftPx.y}
            x2={cs.rightPx.x}
            y2={cs.rightPx.y}
            stroke="#2ec4c6"
            strokeWidth={1.3}
            strokeDasharray="4 4"
          />
          <line
            x1={cs.topPx.x}
            y1={cs.topPx.y}
            x2={cs.bottomPx.x}
            y2={cs.bottomPx.y}
            stroke="#2ec4c6"
            strokeWidth={1.3}
            strokeDasharray="4 4"
          />
          <circle
            cx={cs.centerPx.x}
            cy={cs.centerPx.y}
            r={3.5}
            fill="none"
            stroke="#2ec4c6"
            strokeWidth={1.6}
          />
          <circle cx={cs.topPx.x} cy={cs.topPx.y} r={3} fill="#2ec4c6" opacity={0.8} />
          <circle cx={cs.rightPx.x} cy={cs.rightPx.y} r={3} fill="#2ec4c6" opacity={0.8} />
          <circle cx={cs.bottomPx.x} cy={cs.bottomPx.y} r={3} fill="#2ec4c6" opacity={0.8} />
          <circle cx={cs.leftPx.x} cy={cs.leftPx.y} r={3} fill="#2ec4c6" opacity={0.8} />
        </g>
      ) : null}
      <circle
        cx={x}
        cy={y}
        r={15}
        fill="none"
        stroke="#5cf07c"
        strokeWidth={2}
        data-testid="snap-ring"
      />
      {cs ? (
        <g>
          <circle cx={x} cy={y} r={8.5} fill="none" stroke="#2ec4c6" strokeWidth={2} />
          <line x1={x - 12} y1={y} x2={x + 12} y2={y} stroke="#2ec4c6" strokeWidth={1.5} />
          <line x1={x} y1={y - 12} x2={x} y2={y + 12} stroke="#2ec4c6" strokeWidth={1.5} />
          <circle cx={x} cy={y} r={2.4} fill="#ffd166" />
        </g>
      ) : null}
    </g>
  );
}
