import type { ReactElement } from 'react';
import type { Point2D } from '@3da/core';
import './measure.css';

export type MeasureOverlayModelUi = {
  readonly aPx: Point2D;
  readonly bPx: Point2D;
  readonly cornerPx: Point2D;
  readonly live: boolean;
  readonly readout: {
    readonly distance: string;
    readonly dx: string;
    readonly dy: string;
    readonly angle: string;
  };
};

const ARC_R = 30;
const MIN_LEG_PX = 14;

/** Small arc from the +X screen direction to the measured line (screen Y grows down). */
function angleArcPath(a: Point2D, b: Point2D): string | null {
  const ang = Math.atan2(-(b.y - a.y), b.x - a.x);
  if (Math.abs(ang) < 0.02 || Math.hypot(b.x - a.x, b.y - a.y) < ARC_R * 1.5) return null;
  const end = { x: a.x + ARC_R * Math.cos(ang), y: a.y - ARC_R * Math.sin(ang) };
  const sweep = ang > 0 ? 0 : 1;
  const large = Math.abs(ang) > Math.PI ? 1 : 0;
  return ['M', a.x + ARC_R, a.y, 'A', ARC_R, ARC_R, 0, large, sweep, end.x, end.y]
    .map(String)
    .join(' ');
}

function Label(props: {
  readonly at: Point2D;
  readonly text: string;
  readonly testId: string;
  readonly dx?: number;
  readonly dy?: number;
}): ReactElement {
  return (
    <div
      className="measure-label"
      data-testid={props.testId}
      style={{ left: props.at.x + (props.dx ?? 0), top: props.at.y + (props.dy ?? 0) }}
    >
      {props.text}
    </div>
  );
}

function Legs(props: { readonly m: MeasureOverlayModelUi }): ReactElement | null {
  const { aPx, bPx, cornerPx } = props.m;
  const showX = Math.abs(cornerPx.x - aPx.x) + Math.abs(cornerPx.y - aPx.y) > MIN_LEG_PX;
  const showY = Math.abs(bPx.x - cornerPx.x) + Math.abs(bPx.y - cornerPx.y) > MIN_LEG_PX;
  if (props.m.live || (!showX && !showY)) return null;
  return (
    <g className="measure-legs">
      {showX ? <line x1={aPx.x} y1={aPx.y} x2={cornerPx.x} y2={cornerPx.y} /> : null}
      {showY ? <line x1={cornerPx.x} y1={cornerPx.y} x2={bPx.x} y2={bPx.y} /> : null}
    </g>
  );
}

/**
 * Measure visuals (design/measure frames 01, 02, 05): amber nodes, a solid (or dashed while live)
 * line, the distance on the line, ΔX / ΔY legs, the angle from the X axis and a readout pill.
 * Not part of the sketch and never saved.
 */
export function MeasureOverlay(props: { readonly model: MeasureOverlayModelUi }): ReactElement {
  const m = props.model;
  const mid = { x: (m.aPx.x + m.bPx.x) / 2, y: (m.aPx.y + m.bPx.y) / 2 };
  const arc = m.live ? null : angleArcPath(m.aPx, m.bPx);
  const r = m.readout;
  return (
    <div className="measure-layer" data-testid="measure-overlay" data-live={m.live}>
      <svg className="measure-svg" aria-hidden="true">
        <Legs m={m} />
        <line
          className={`measure-line${m.live ? ' measure-line--live' : ''}`}
          x1={m.aPx.x}
          y1={m.aPx.y}
          x2={m.bPx.x}
          y2={m.bPx.y}
        />
        {arc ? <path className="measure-arc" d={arc} /> : null}
        <circle className="measure-node" cx={m.aPx.x} cy={m.aPx.y} r={5.5} />
        <circle
          className={`measure-node${m.live ? ' measure-node--open' : ''}`}
          cx={m.bPx.x}
          cy={m.bPx.y}
          r={5.5}
        />
      </svg>
      <Label at={mid} text={r.distance} testId="measure-label-distance" dy={-18} />
      {m.live ? null : (
        <Label at={m.aPx} text={r.angle} testId="measure-label-angle" dx={58} dy={-14} />
      )}
      <div className="measure-pill" data-testid="measure-readout" role="status">
        <span className="measure-pill__k">{m.live ? 'Measure · second point' : 'Measure'}</span>
        <b>{r.distance}</b>
        <span>ΔX {r.dx}</span>
        <span>ΔY {r.dy}</span>
        <span>∠ {r.angle}</span>
        {m.live ? null : <span className="measure-pill__k">Esc clears</span>}
      </div>
    </div>
  );
}
