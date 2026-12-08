import type { ReactElement } from 'react';
import type { Point2D } from '@3da/core';
import './measure.css';

export type MeasurePointOverlayModelUi = {
  readonly kind?: 'points' | undefined;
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

export type MeasureSegmentPx = {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
};

export type MeasureElementReadoutUi =
  | { readonly kind: 'edge'; readonly lengthText: string }
  | { readonly kind: 'face'; readonly areaText: string; readonly perimeterText: string }
  | { readonly kind: 'pending'; readonly label: string };

export type MeasureElementOverlayModelUi = {
  readonly kind: 'edge' | 'face';
  readonly hoverOnly: boolean;
  readonly segmentsPx: readonly MeasureSegmentPx[];
  readonly polygonsPx: readonly string[];
  readonly endNodesPx: readonly Point2D[];
  readonly anchorPx: Point2D | null;
  readonly labelText: string | null;
  readonly readout: MeasureElementReadoutUi | null;
};

export type MeasureAngleOverlayModelUi = {
  readonly kind: 'angle';
  readonly live: boolean;
  readonly line1Px: MeasureSegmentPx;
  readonly line2Px: MeasureSegmentPx | null;
  readonly apexPx: Point2D | null;
  readonly arcPath: string | null;
  readonly labelAtPx: Point2D | null;
  readonly readout: {
    readonly acuteText: string;
    readonly obtuseText: string;
    readonly parallel: boolean;
  } | null;
};

export type MeasureOverlayModelUi =
  MeasurePointOverlayModelUi | MeasureElementOverlayModelUi | MeasureAngleOverlayModelUi;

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

function Legs(props: { readonly m: MeasurePointOverlayModelUi }): ReactElement | null {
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

function isElementModel(model: MeasureOverlayModelUi): model is MeasureElementOverlayModelUi {
  return model.kind === 'edge' || model.kind === 'face';
}

function AngleMeasureOverlay(props: { readonly m: MeasureAngleOverlayModelUi }): ReactElement {
  const { m } = props;
  return (
    <div className="measure-layer" data-testid="measure-overlay" data-live={m.live}>
      <svg className="measure-svg" aria-hidden="true">
        <line
          className="measure-edge-line"
          x1={m.line1Px.x1}
          y1={m.line1Px.y1}
          x2={m.line1Px.x2}
          y2={m.line1Px.y2}
        />
        {m.line2Px ? (
          <line
            className="measure-edge-line"
            x1={m.line2Px.x1}
            y1={m.line2Px.y1}
            x2={m.line2Px.x2}
            y2={m.line2Px.y2}
          />
        ) : null}
        {m.arcPath ? <path className="measure-arc" d={m.arcPath} /> : null}
        {m.apexPx ? (
          <circle className="measure-node" cx={m.apexPx.x} cy={m.apexPx.y} r={4.5} />
        ) : null}
      </svg>
      {m.labelAtPx && m.readout ? (
        <Label at={m.labelAtPx} text={m.readout.acuteText} testId="measure-label-angle" />
      ) : null}
      <div className="measure-pill" data-testid="measure-readout" role="status">
        <span className="measure-pill__k">Measure · angle</span>
        {m.readout ? (
          <>
            <span>
              Angle <b>{m.readout.acuteText}</b>
            </span>
            {!m.readout.parallel ? (
              <span>Supp. {m.readout.obtuseText}</span>
            ) : (
              <span>Parallel</span>
            )}
            <span className="measure-pill__k">Esc clears</span>
          </>
        ) : (
          <span>Click second line</span>
        )}
      </div>
    </div>
  );
}

function renderElementReadout(readout: MeasureElementReadoutUi | null): ReactElement | null {
  if (!readout) return null;
  if (readout.kind === 'pending') {
    return (
      <div className="measure-pill" data-testid="measure-readout" role="status">
        <span className="measure-pill__k">{readout.label}</span>
      </div>
    );
  }
  if (readout.kind === 'edge') {
    return (
      <div className="measure-pill" data-testid="measure-readout" role="status">
        <span className="measure-pill__k">Measure · edge</span>
        <span>
          Edge length <b>{readout.lengthText}</b>
        </span>
        <span className="measure-pill__k">Esc clears</span>
      </div>
    );
  }
  return (
    <div className="measure-pill" data-testid="measure-readout" role="status">
      <span className="measure-pill__k">Measure · face</span>
      <span>
        Area <b>{readout.areaText}</b>
      </span>
      <span>Perimeter {readout.perimeterText}</span>
      <span className="measure-pill__k">Esc clears</span>
    </div>
  );
}

function ElementMeasureOverlay(props: { readonly m: MeasureElementOverlayModelUi }): ReactElement {
  const { m } = props;
  const lineClass =
    m.kind === 'edge'
      ? `measure-edge-line${m.hoverOnly ? ' measure-edge-line--hover' : ''}`
      : `measure-face-outline${m.hoverOnly ? ' measure-face-outline--hover' : ''}`;
  return (
    <div
      className="measure-layer"
      data-testid="measure-overlay"
      data-element-kind={m.kind}
      data-hover-only={m.hoverOnly}
    >
      <svg className="measure-svg" aria-hidden="true">
        {m.polygonsPx.map((pts, i) => (
          <polygon key={`p${String(i)}`} className="measure-face-tint" points={pts} />
        ))}
        {m.segmentsPx.map((seg, i) => (
          <line
            key={`s${String(i)}`}
            className={lineClass}
            x1={seg.x1}
            y1={seg.y1}
            x2={seg.x2}
            y2={seg.y2}
          />
        ))}
        {m.endNodesPx.map((pt, i) => (
          <circle key={`n${String(i)}`} className="measure-node" cx={pt.x} cy={pt.y} r={5} />
        ))}
      </svg>
      {m.anchorPx && m.labelText ? (
        <Label at={m.anchorPx} text={m.labelText} testId="measure-label-element" dy={-18} />
      ) : null}
      {renderElementReadout(m.readout)}
    </div>
  );
}

/**
 * Measure visuals (design/measure frames 01-05): amber nodes/edges/face outline and readout pill.
 * Not part of the sketch or model and never saved.
 */
export function MeasureOverlay(props: { readonly model: MeasureOverlayModelUi }): ReactElement {
  if (props.model.kind === 'angle') {
    return <AngleMeasureOverlay m={props.model} />;
  }
  if (isElementModel(props.model)) {
    return <ElementMeasureOverlay m={props.model} />;
  }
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
