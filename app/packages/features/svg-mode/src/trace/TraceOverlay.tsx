import type { ReactElement } from 'react';
import type { Point2D, Vec2Mm } from '@3da/core';
import type { TracePrimitiveMm, TraceResult } from './traceTypes';
import './tracePanel.css';

export type TraceOverlayProps = {
  readonly width: number;
  readonly height: number;
  readonly boundaryMm: readonly Vec2Mm[];
  readonly boundaryClosed: boolean;
  readonly excludePolysMm: readonly (readonly Vec2Mm[])[];
  readonly activeExcludeMm: readonly Vec2Mm[];
  readonly hoverMm: Vec2Mm | null;
  readonly result: TraceResult | null;
  readonly toScreen: (ptMm: Vec2Mm) => Point2D;
};

function pointsAttr(pts: readonly Vec2Mm[], toScreen: (p: Vec2Mm) => Point2D): string {
  return pts
    .map((p) => {
      const s = toScreen(p);
      return `${s.x.toFixed(1)},${s.y.toFixed(1)}`;
    })
    .join(' ');
}

function primitiveToPath(prim: TracePrimitiveMm, toScreen: (p: Vec2Mm) => Point2D): string {
  if (prim.kind === 'line') {
    const a = toScreen(prim.start);
    const b = toScreen(prim.end);
    return `M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
  }
  if (prim.kind === 'arc') {
    const a = toScreen(prim.start);
    const m = toScreen(prim.mid);
    const b = toScreen(prim.end);
    return `M${a.x.toFixed(1)} ${a.y.toFixed(1)}Q${m.x.toFixed(1)} ${m.y.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
  }
  if (prim.kind === 'circle') {
    const c = toScreen(prim.center);
    const rim = toScreen({ x: prim.center.x + prim.radiusMm, y: prim.center.y });
    const rPx = Math.max(1, Math.hypot(rim.x - c.x, rim.y - c.y));
    return `M${(c.x - rPx).toFixed(1)} ${c.y.toFixed(1)}a${rPx.toFixed(1)} ${rPx.toFixed(1)} 0 1 0 ${(rPx * 2).toFixed(1)} 0a${rPx.toFixed(1)} ${rPx.toFixed(1)} 0 1 0 ${(-rPx * 2).toFixed(1)} 0`;
  }
  if (prim.controlPoints.length < 2) return '';
  const cmds = prim.controlPoints.map((pt, idx) => {
    const s = toScreen(pt);
    return `${idx === 0 ? 'M' : 'L'}${s.x.toFixed(1)} ${s.y.toFixed(1)}`;
  });
  if (prim.closed) cmds.push('Z');
  return cmds.join('');
}

function TraceExcludeLayers(props: {
  readonly excludePolysMm: readonly (readonly Vec2Mm[])[];
  readonly activeExcludeMm: readonly Vec2Mm[];
  readonly toScreen: (ptMm: Vec2Mm) => Point2D;
}): ReactElement {
  return (
    <>
      {props.excludePolysMm.map((poly, idx) => (
        <polygon
          key={`excl-${String(idx)}`}
          data-testid={`trace-exclude-${String(idx)}`}
          points={pointsAttr(poly, props.toScreen)}
          fill="rgba(255, 138, 61, 0.1)"
          stroke="#ff8a3d"
          strokeWidth={1.6}
          strokeDasharray="5 4"
        />
      ))}
      {props.activeExcludeMm.length >= 2 ? (
        <polyline
          points={pointsAttr(props.activeExcludeMm, props.toScreen)}
          fill="none"
          stroke="#ff8a3d"
          strokeWidth={1.6}
          strokeDasharray="5 4"
        />
      ) : null}
    </>
  );
}

function TraceBoundaryLayers(props: {
  readonly boundaryMm: readonly Vec2Mm[];
  readonly boundaryClosed: boolean;
  readonly excludePolysMm: readonly (readonly Vec2Mm[])[];
  readonly activeExcludeMm: readonly Vec2Mm[];
  readonly hoverMm: Vec2Mm | null;
  readonly toScreen: (ptMm: Vec2Mm) => Point2D;
}): ReactElement {
  const { boundaryMm, boundaryClosed, excludePolysMm, activeExcludeMm, hoverMm, toScreen } = props;
  const lastBnd = boundaryMm[boundaryMm.length - 1];
  const openRubber: readonly [Point2D, Point2D] | null =
    !boundaryClosed && lastBnd && hoverMm ? [toScreen(lastBnd), toScreen(hoverMm)] : null;

  return (
    <>
      {boundaryMm.length >= 2 ? (
        boundaryClosed ? (
          <polygon
            data-testid="trace-boundary-polygon"
            points={pointsAttr(boundaryMm, toScreen)}
            fill="rgba(46, 196, 198, 0.06)"
            stroke="#2ec4c6"
            strokeWidth={1.8}
            strokeDasharray="7 5"
          />
        ) : (
          <polyline
            data-testid="trace-boundary-draft"
            points={pointsAttr(boundaryMm, toScreen)}
            fill="none"
            stroke="#2ec4c6"
            strokeWidth={1.8}
            strokeDasharray="7 5"
          />
        )
      ) : null}
      {openRubber ? (
        <line
          x1={openRubber[0].x}
          y1={openRubber[0].y}
          x2={openRubber[1].x}
          y2={openRubber[1].y}
          stroke="#2ec4c6"
          strokeWidth={1.2}
          strokeDasharray="3 4"
          strokeOpacity={0.75}
        />
      ) : null}
      {!boundaryClosed
        ? boundaryMm.map((pt, idx) => {
            const s = toScreen(pt);
            return (
              <rect
                key={`bnd-pt-${String(idx)}`}
                x={s.x - 3.5}
                y={s.y - 3.5}
                width={7}
                height={7}
                fill="#111"
                stroke={idx === 0 && boundaryMm.length >= 3 ? '#ff8a3d' : '#2ec4c6'}
                strokeWidth={1.5}
              />
            );
          })
        : null}
      <TraceExcludeLayers
        excludePolysMm={excludePolysMm}
        activeExcludeMm={activeExcludeMm}
        toScreen={toScreen}
      />
    </>
  );
}

function TraceNodeMarkers(props: {
  readonly result: TraceResult;
  readonly toScreen: (ptMm: Vec2Mm) => Point2D;
}): ReactElement {
  const { result, toScreen } = props;
  return (
    <>
      {result.cornerNodesMm.map((pt, idx) => {
        const s = toScreen(pt);
        return (
          <rect
            key={`node-${String(idx)}`}
            x={s.x - 3}
            y={s.y - 3}
            width={6}
            height={6}
            fill="#111"
            stroke="#2ec4c6"
            strokeWidth={1.3}
          />
        );
      })}
      {result.hvBadgesMm.map((b, idx) => {
        const s = toScreen({ x: b.xMm, y: b.yMm });
        return (
          <g key={`hv-${String(idx)}`} data-testid="trace-hv-badge">
            <rect
              x={s.x - 8}
              y={s.y - 8}
              width={16}
              height={16}
              rx={4}
              fill="#111"
              stroke="#2ec4c6"
              strokeWidth={1.2}
            />
            <text
              x={s.x}
              y={s.y + 4}
              fill="#2ec4c6"
              fontSize={10}
              fontWeight={700}
              textAnchor="middle"
            >
              {b.kind}
            </text>
          </g>
        );
      })}
    </>
  );
}

function TracePreviewLayers(props: {
  readonly result: TraceResult | null;
  readonly toScreen: (ptMm: Vec2Mm) => Point2D;
}): ReactElement | null {
  const { result, toScreen } = props;
  if (!result) return null;
  const previewPath = result.primitives.map((p) => primitiveToPath(p, toScreen)).join('');
  return (
    <>
      {previewPath !== '' ? (
        <path
          data-testid="trace-preview-paths"
          data-node-count={result.nodeCount}
          data-primitive-count={result.primitives.length}
          d={previewPath}
          fill="none"
          stroke="#2ec4c6"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
      {result.skippedSpecksMm.map((pt, idx) => {
        const s = toScreen(pt);
        return (
          <circle
            key={`speck-${String(idx)}`}
            cx={s.x}
            cy={s.y}
            r={6}
            fill="none"
            stroke="#8b939b"
            strokeWidth={1.2}
            strokeDasharray="2 2"
          />
        );
      })}
      <TraceNodeMarkers result={result} toScreen={toScreen} />
    </>
  );
}

/** Renders the Trace boundary, exclude areas, live turquoise preview, corner nodes, and H/V badges. */
export function TraceOverlay(props: TraceOverlayProps): ReactElement {
  return (
    <svg
      className="trace-overlay"
      width={props.width}
      height={props.height}
      viewBox={`0 0 ${String(props.width)} ${String(props.height)}`}
      data-testid="trace-overlay"
      aria-hidden="true"
    >
      <TraceBoundaryLayers
        boundaryMm={props.boundaryMm}
        boundaryClosed={props.boundaryClosed}
        excludePolysMm={props.excludePolysMm}
        activeExcludeMm={props.activeExcludeMm}
        hoverMm={props.hoverMm}
        toScreen={props.toScreen}
      />
      <TracePreviewLayers result={props.result} toScreen={props.toScreen} />
    </svg>
  );
}
