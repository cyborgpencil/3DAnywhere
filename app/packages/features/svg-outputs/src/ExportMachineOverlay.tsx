import type { ReactElement } from 'react';
import type { Point2D, Vec2Mm } from '@3da/core';
import type { MachineExportPlan } from './types';
import './export-machine.css';

export type ExportMachineOverlayProps = {
  readonly width: number;
  readonly height: number;
  readonly plan: MachineExportPlan;
  readonly toScreen: (ptMm: Vec2Mm) => Point2D;
};

/** Renders cut-order numbered turquoise badges and grey dashed rapid travel moves on the canvas. */
export function ExportMachineOverlay(props: ExportMachineOverlayProps): ReactElement {
  const { width, height, plan, toScreen } = props;
  return (
    <svg
      className="machine-overlay"
      width={width}
      height={height}
      viewBox={`0 0 ${String(width)} ${String(height)}`}
      data-testid="machine-export-overlay"
      aria-hidden="true"
    >
      {plan.travels.map((travel, idx) => {
        const fromPx = toScreen(travel.fromMm);
        const toPx = toScreen(travel.toMm);
        return (
          <line
            key={`travel-${String(idx)}`}
            data-testid="machine-travel-move"
            x1={fromPx.x}
            y1={fromPx.y}
            x2={toPx.x}
            y2={toPx.y}
            stroke="#8b939b"
            strokeWidth={1.3}
            strokeDasharray="3 4"
          />
        );
      })}
      {plan.paths.map((path, idx) => {
        const posPx = toScreen(path.labelPosMm);
        const num = idx + 1;
        return (
          <g key={path.id} data-testid={`machine-order-badge-${String(num)}`}>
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
    </svg>
  );
}
