import { useEffect, useRef, type ReactElement } from 'react';
import { CNC_TOOL_BY_ID, type Point2D, type Vec2Mm } from '@3da/core';
import { renderHeightfieldToRgba } from './cncSimHeightfield';
import type { CncSimState, SimRunFlag } from './cncSimulation';
import type { CncPlan, CncStockBounds } from './types';
import type { SimShowMode } from './useCncSimulation';
import './cnc-simulation.css';

export type CncSimulationCanvasProps = {
  readonly width: number;
  readonly height: number;
  readonly stock: CncStockBounds;
  readonly cncPlan: CncPlan;
  readonly simState: CncSimState | null;
  readonly listedFlags: readonly SimRunFlag[];
  readonly showMode: SimShowMode;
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

function stockPolygonPoints(stock: CncStockBounds, toScreen: (ptMm: Vec2Mm) => Point2D): string {
  const pts = [
    toScreen({ x: stock.minX, y: stock.maxY }),
    toScreen({ x: stock.maxX, y: stock.maxY }),
    toScreen({ x: stock.maxX, y: stock.minY }),
    toScreen({ x: stock.minX, y: stock.minY }),
  ];
  return pts.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
}

function toolDiameterMm(tool: number, cncPlan?: CncPlan): number {
  const spec = cncPlan?.toolGroups.find((g) => g.toolNumber === tool)?.toolSpec;
  if (spec) return Math.max(0.2, spec.diameterMm || spec.tipDiameterMm || 1);
  if (tool === 1) return CNC_TOOL_BY_ID.t1.diameterMm;
  if (tool === 2) return CNC_TOOL_BY_ID.t2.diameterMm;
  return CNC_TOOL_BY_ID.t3.diameterMm;
}

function FlagWarningMarks(props: {
  readonly listedFlags: readonly SimRunFlag[];
  readonly toScreen: (ptMm: Vec2Mm) => Point2D;
}): ReactElement {
  return (
    <>
      {props.listedFlags.map((flag, idx) => {
        if (flag.severity !== 'warning') return null;
        const pt = props.toScreen({ x: flag.position.x, y: flag.position.y });
        return (
          <g key={`flag-mark-${String(idx)}`} data-testid={`machine-sim-flag-mark-${String(idx)}`}>
            <line
              x1={pt.x - 5}
              y1={pt.y - 5}
              x2={pt.x + 5}
              y2={pt.y + 5}
              stroke="#e5534b"
              strokeWidth={2}
              strokeLinecap="round"
            />
            <line
              x1={pt.x + 5}
              y1={pt.y - 5}
              x2={pt.x - 5}
              y2={pt.y + 5}
              stroke="#e5534b"
              strokeWidth={2}
              strokeLinecap="round"
            />
          </g>
        );
      })}
    </>
  );
}

function ToolMarker(props: {
  readonly simState: CncSimState | null;
  readonly cncPlan: CncPlan;
  readonly pxPerMm: number;
  readonly toScreen: (ptMm: Vec2Mm) => Point2D;
}): ReactElement | null {
  if (!props.simState) return null;
  const pt = props.toScreen({ x: props.simState.toolPos.x, y: props.simState.toolPos.y });
  const radiusPx = Math.max(
    3,
    toolDiameterMm(props.simState.tool, props.cncPlan) * props.pxPerMm * 0.5,
  );
  const arm = radiusPx + 3;
  return (
    <g data-testid="machine-sim-tool">
      <circle
        cx={pt.x}
        cy={pt.y}
        r={radiusPx}
        fill="rgba(255, 255, 255, 0.14)"
        stroke="#ffffff"
        strokeWidth={1.5}
      />
      <line
        x1={pt.x - arm}
        y1={pt.y}
        x2={pt.x + arm}
        y2={pt.y}
        stroke="#ffffff"
        strokeWidth={1.2}
      />
      <line
        x1={pt.x}
        y1={pt.y - arm}
        x2={pt.x}
        y2={pt.y + arm}
        stroke="#ffffff"
        strokeWidth={1.2}
      />
    </g>
  );
}

function CncSimulationSvgOverlay(props: {
  readonly width: number;
  readonly height: number;
  readonly stock: CncStockBounds;
  readonly cncPlan: CncPlan;
  readonly simState: CncSimState | null;
  readonly listedFlags: readonly SimRunFlag[];
  readonly showPaths: boolean;
  readonly pxPerMm: number;
  readonly toScreen: (ptMm: Vec2Mm) => Point2D;
}): ReactElement {
  const { width, height, stock, cncPlan, simState, listedFlags, showPaths, pxPerMm, toScreen } =
    props;
  return (
    <svg
      className="machine-overlay"
      width={width}
      height={height}
      viewBox={`0 0 ${String(width)} ${String(height)}`}
    >
      <polygon
        points={stockPolygonPoints(stock, toScreen)}
        fill="none"
        stroke="#5f666c"
        strokeWidth={1.3}
        strokeDasharray="4 4"
      />
      {showPaths
        ? cncPlan.allPaths.map((path) => (
            <path
              key={path.id}
              d={polylineToSvgD(path.pointsMm, toScreen, path.closed)}
              fill="none"
              stroke="#2ec4c6"
              strokeWidth={1.2}
              strokeDasharray="4 3"
              strokeOpacity={0.75}
              strokeLinejoin="round"
            />
          ))
        : null}
      <FlagWarningMarks listedFlags={listedFlags} toScreen={toScreen} />
      <ToolMarker simState={simState} cncPlan={cncPlan} pxPerMm={pxPerMm} toScreen={toScreen} />
    </svg>
  );
}

/** Top-view stock heightfield canvas plus toolpath, warning-cross, and tool-marker SVG overlay. */
export function CncSimulationCanvas(props: CncSimulationCanvasProps): ReactElement {
  const { width, height, stock, cncPlan, simState, listedFlags, showMode, toScreen } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rgbaRef = useRef<Uint8ClampedArray<ArrayBuffer> | null>(null);

  const hf = simState?.heightfield ?? null;
  const cols = hf?.cols ?? 1;
  const rows = hf?.rows ?? 1;
  const cellSizeMm = hf?.cellSizeMm ?? 0.5;

  const gridTopLeft = toScreen({ x: stock.minX, y: stock.maxY });
  const gridBottomRight = toScreen({
    x: stock.minX + cols * cellSizeMm,
    y: stock.maxY - rows * cellSizeMm,
  });
  const gridLeftPx = Math.min(gridTopLeft.x, gridBottomRight.x);
  const gridTopPx = Math.min(gridTopLeft.y, gridBottomRight.y);
  const gridWidthPx = Math.max(1, Math.abs(gridBottomRight.x - gridTopLeft.x));
  const gridHeightPx = Math.max(1, Math.abs(gridBottomRight.y - gridTopLeft.y));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !hf) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const byteLen = hf.cols * hf.rows * 4;
    if (!rgbaRef.current || rgbaRef.current.length !== byteLen) {
      rgbaRef.current = new Uint8ClampedArray(new ArrayBuffer(byteLen));
    }
    const rgba = rgbaRef.current;
    renderHeightfieldToRgba(hf, rgba);
    const imgData = new ImageData(rgba, hf.cols, hf.rows);
    ctx.putImageData(imgData, 0, 0);
  }, [hf, simState]);

  const showPaths = showMode === 'paths' || showMode === 'both';
  const showStock = showMode === 'stock' || showMode === 'both';
  const unitRight = toScreen({ x: stock.minX + 1, y: stock.maxY });
  const pxPerMm = Math.max(
    0.5,
    Math.hypot(unitRight.x - gridTopLeft.x, unitRight.y - gridTopLeft.y),
  );

  return (
    <div className="machine-sim-stage" aria-hidden="true">
      <canvas
        ref={canvasRef}
        width={cols}
        height={rows}
        data-testid="machine-sim-canvas"
        data-painted={String(simState?.paintedCells ?? 0)}
        className="machine-sim-canvas"
        style={{
          left: `${gridLeftPx.toFixed(2)}px`,
          top: `${gridTopPx.toFixed(2)}px`,
          width: `${gridWidthPx.toFixed(2)}px`,
          height: `${gridHeightPx.toFixed(2)}px`,
          opacity: showStock && hf ? 1 : 0,
        }}
      />
      <CncSimulationSvgOverlay
        width={width}
        height={height}
        stock={stock}
        cncPlan={cncPlan}
        simState={simState}
        listedFlags={listedFlags}
        showPaths={showPaths}
        pxPerMm={pxPerMm}
        toScreen={toScreen}
      />
    </div>
  );
}
