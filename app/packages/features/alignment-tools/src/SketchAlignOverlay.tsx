import type { ReactElement } from 'react';

export type SketchAlignOverlayProps = {
  readonly open: boolean;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly ghost: readonly { readonly x: number; readonly y: number }[];
  readonly guide: {
    readonly x1: number;
    readonly y1: number;
    readonly x2: number;
    readonly y2: number;
  } | null;
};

function polyline(points: readonly { readonly x: number; readonly y: number }[]): string {
  return points.map((p) => `${String(p.x)},${String(p.y)}`).join(' ');
}

/** Cyan ghost and dashed guide for a sketch align, in canvas pixels. */
export function SketchAlignOverlay(props: SketchAlignOverlayProps): ReactElement | null {
  if (!props.open || props.viewport.width <= 0) return null;
  const ghost = props.ghost.length >= 2 ? polyline(props.ghost) : null;
  const guide = props.guide;
  if (!ghost && !guide) return null;
  return (
    <svg
      data-testid="align-guide-overlay"
      viewBox={`0 0 ${String(props.viewport.width)} ${String(props.viewport.height)}`}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 18,
      }}
    >
      {ghost ? (
        <polyline
          data-testid="align-sketch-ghost"
          points={ghost}
          fill="rgba(46, 196, 198, 0.28)"
          stroke="#2ec4c6"
          strokeWidth="2.2"
        />
      ) : null}
      {guide ? (
        <line
          x1={guide.x1}
          y1={guide.y1}
          x2={guide.x2}
          y2={guide.y2}
          stroke="#2ec4c6"
          strokeWidth="2.2"
          strokeDasharray="6 4"
        />
      ) : null}
    </svg>
  );
}
