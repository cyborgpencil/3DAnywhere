import type { ReactElement } from 'react';
import type { DisplayUnit, Vec3Mm } from '@3da/core';
import { formatGuideDistanceLabel } from './alignGeometry';
import type { AlignComputeResult } from './types';

export type ScreenProj = {
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
};

export type AlignOverlayLayerProps = {
  readonly open: boolean;
  readonly result: AlignComputeResult;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly displayUnit: DisplayUnit;
  readonly projectPoint: (pt: Vec3Mm) => ScreenProj;
};

export function AlignOverlayLayer(props: AlignOverlayLayerProps): ReactElement | null {
  if (!props.open || !props.result.ok) return null;
  const fromPx = props.projectPoint(props.result.guideFromMm);
  const toPx = props.projectPoint(props.result.guideToMm);
  if (!fromPx.visible || !toPx.visible) return null;
  const midX = (fromPx.x + toPx.x) * 0.5;
  const midY = (fromPx.y + toPx.y) * 0.5 - 10;
  const label = formatGuideDistanceLabel(
    props.result.guideFromMm,
    props.result.guideToMm,
    props.displayUnit,
  );
  const dx = toPx.x - fromPx.x;
  const dy = toPx.y - fromPx.y;
  const showLabel = Math.hypot(dx, dy) > 28;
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
      <line
        x1={fromPx.x}
        y1={fromPx.y}
        x2={toPx.x}
        y2={toPx.y}
        stroke="#2ec4c6"
        strokeWidth="2.2"
        strokeDasharray="6 4"
      />
      <circle
        cx={fromPx.x}
        cy={fromPx.y}
        r="4.5"
        fill="#ffd166"
        stroke="#0d1f20"
        strokeWidth="1.5"
      />
      <circle cx={toPx.x} cy={toPx.y} r="6.5" fill="none" stroke="#2ec4c6" strokeWidth="2.2" />
      <circle cx={toPx.x} cy={toPx.y} r="2.2" fill="#2ec4c6" />
      {showLabel ? (
        <g transform={`translate(${String(midX)}, ${String(midY)})`}>
          <rect
            x="-34"
            y="-11"
            width="68"
            height="19"
            rx="6"
            fill="rgba(18, 22, 26, 0.9)"
            stroke="rgba(46, 196, 198, 0.65)"
            strokeWidth="1"
          />
          <text x="0" y="2" textAnchor="middle" fill="#e9eef2" fontSize="11" fontWeight="600">
            {label}
          </text>
        </g>
      ) : null}
    </svg>
  );
}
