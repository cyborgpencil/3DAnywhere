import type { ReactElement } from 'react';
import type { Point2D, Vec2Mm } from '@3da/core';
import { DEFAULT_CHORD_TOLERANCE_MM, flattenArcMm, flattenCircleMm } from './splineFlatten';
import type { MachineExportPlan, PlannedCutPath } from './types';
import './export-machine.css';

export type ExportMachineOverlayProps = {
  readonly width: number;
  readonly height: number;
  readonly plan: MachineExportPlan;
  readonly toScreen: (ptMm: Vec2Mm) => Point2D;
};

function polylineToSvgD(
  points: readonly Vec2Mm[],
  toScreen: (ptMm: Vec2Mm) => Point2D,
  closed = false,
): string {
  const first = points[0];
  if (!first || points.length === 0) return '';
  const cmds = points.map((pt, idx) => {
    const px = toScreen(pt);
    return `${idx === 0 ? 'M' : 'L'}${px.x.toFixed(1)} ${px.y.toFixed(1)}`;
  });
  return closed ? `${cmds.join('')}Z` : cmds.join('');
}

function pathToScreenSvgD(path: PlannedCutPath, toScreen: (ptMm: Vec2Mm) => Point2D): string {
  const pts: Vec2Mm[] = [path.startMm];
  let cursor = path.startMm;
  for (const seg of path.segments) {
    if (seg.kind === 'line') {
      pts.push(seg.endMm);
      cursor = seg.endMm;
    } else if (seg.kind === 'arc') {
      const arcPts = flattenArcMm(
        cursor,
        seg.centerMm,
        seg.radiusMm,
        seg.endMm,
        seg.ccw,
        DEFAULT_CHORD_TOLERANCE_MM,
      );
      pts.push(...arcPts.slice(1));
      cursor = seg.endMm;
    } else {
      const cirPts = flattenCircleMm(seg.centerMm, seg.radiusMm, DEFAULT_CHORD_TOLERANCE_MM);
      return polylineToSvgD(cirPts.slice(0, -1), toScreen, true);
    }
  }
  return polylineToSvgD(pts, toScreen, path.closed);
}

function MachineOrderBadges(props: {
  readonly paths: readonly PlannedCutPath[];
  readonly toScreen: (ptMm: Vec2Mm) => Point2D;
}): ReactElement {
  return (
    <>
      {props.paths.map((path, idx) => {
        const posPx = props.toScreen(path.labelPosMm);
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
    </>
  );
}

function CncPlanOverlay(props: {
  readonly cnc: NonNullable<MachineExportPlan['cnc']>;
  readonly toScreen: (ptMm: Vec2Mm) => Point2D;
}): ReactElement {
  const { cnc, toScreen } = props;
  const stockPts = cnc.stock
    ? [
        toScreen({ x: cnc.stock.minX, y: cnc.stock.minY }),
        toScreen({ x: cnc.stock.maxX, y: cnc.stock.minY }),
        toScreen({ x: cnc.stock.maxX, y: cnc.stock.maxY }),
        toScreen({ x: cnc.stock.minX, y: cnc.stock.maxY }),
      ]
    : null;
  const stockPoly = stockPts
    ? stockPts.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ')
    : null;

  return (
    <>
      {stockPoly ? (
        <polygon
          data-testid="machine-cnc-stock"
          points={stockPoly}
          fill="#2a2f34"
          fillOpacity={0.35}
          stroke="#5f666c"
          strokeWidth={1.4}
          strokeDasharray="4 4"
        />
      ) : null}
      {cnc.allPaths.map((path) => (
        <path
          key={path.id}
          data-testid="machine-cnc-path"
          d={polylineToSvgD(path.pointsMm, toScreen, path.closed)}
          fill="none"
          stroke="#2ec4c6"
          strokeWidth={1.6}
          strokeLinejoin="round"
        />
      ))}
      {cnc.tabs.map((tab, idx) => {
        const px = toScreen(tab.centerMm);
        return (
          <rect
            key={`cnc-tab-${String(idx)}`}
            data-testid="machine-cnc-tab"
            x={px.x - 5}
            y={px.y - 5}
            width={10}
            height={10}
            fill="#ff8a3d"
          />
        );
      })}
    </>
  );
}

/** Renders CNC toolpaths, kerf paths, drag-knife swivel loops, travel moves, and cut-order badges. */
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
      {plan.cnc ? (
        <CncPlanOverlay cnc={plan.cnc} toScreen={toScreen} />
      ) : (
        <>
          {plan.paths.map((path) =>
            path.kerfOffset ? (
              <path
                key={`kerf-${path.id}`}
                data-testid="machine-kerf-path"
                d={pathToScreenSvgD(path, toScreen)}
                fill="none"
                stroke="#2ec4c6"
                strokeWidth={1.6}
                strokeLinejoin="round"
              />
            ) : null,
          )}
          {plan.paths.flatMap((path) =>
            (path.swivelLoops ?? []).map((loop, loopIdx) => (
              <path
                key={`swivel-${path.id}-${String(loopIdx)}`}
                data-testid="machine-swivel-loop"
                d={polylineToSvgD(loop, toScreen)}
                fill="none"
                stroke="#2ec4c6"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )),
          )}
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
          <MachineOrderBadges paths={plan.paths} toScreen={toScreen} />
        </>
      )}
    </svg>
  );
}
