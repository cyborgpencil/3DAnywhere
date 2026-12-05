import type { CSSProperties, ReactElement } from 'react';
import type { LongPressFeedback } from '@3da/input';
import './canvas.css';

export type LongPressRingProps = {
  readonly feedback: LongPressFeedback | null;
};

const RING_RADIUS_PX = 30;
const RING_STROKE_PX = 3;
const RING_SIZE_PX = 68;
const RING_CENTER_PX = RING_SIZE_PX / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS_PX;

/** Turquoise closing ring shown around a touch/pen long-press point from 150 ms until 450 ms. */
export function LongPressRing({ feedback }: LongPressRingProps): ReactElement | null {
  if (!feedback) {
    return null;
  }
  const durationMs = Math.max(1, feedback.holdMs - feedback.delayMs);
  const style = {
    left: `${String(Math.round(feedback.position.x))}px`,
    top: `${String(Math.round(feedback.position.y))}px`,
    '--lp-circumference': RING_CIRCUMFERENCE.toFixed(2),
    '--lp-duration': `${String(durationMs)}ms`,
  } as CSSProperties;

  return (
    <div className="long-press-ring" style={style} data-testid="long-press-ring" aria-hidden="true">
      <svg
        width={RING_SIZE_PX}
        height={RING_SIZE_PX}
        viewBox={`0 0 ${String(RING_SIZE_PX)} ${String(RING_SIZE_PX)}`}
      >
        <circle
          cx={RING_CENTER_PX}
          cy={RING_CENTER_PX}
          r={RING_RADIUS_PX}
          fill="#2ec4c6"
          fillOpacity={0.08}
        />
        <circle
          className="long-press-ring__stroke"
          cx={RING_CENTER_PX}
          cy={RING_CENTER_PX}
          r={RING_RADIUS_PX}
          fill="none"
          stroke="#2ec4c6"
          strokeWidth={RING_STROKE_PX}
          strokeLinecap="round"
          strokeDasharray={RING_CIRCUMFERENCE.toFixed(2)}
          transform={`rotate(-90 ${String(RING_CENTER_PX)} ${String(RING_CENTER_PX)})`}
        />
      </svg>
    </div>
  );
}
