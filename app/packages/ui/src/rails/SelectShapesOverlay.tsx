import type { ReactElement } from 'react';
import '../model/model-chrome.css';

export type OverlayBoxPx = {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
};

export type OverlayCirclePx = {
  readonly centerX: number;
  readonly centerY: number;
  readonly radiusPx: number;
};

export type OverlayPointPx = {
  readonly x: number;
  readonly y: number;
};

export type SelectShapesOverlayProps = {
  readonly box?: OverlayBoxPx | null | undefined;
  readonly boxTestId?: string | undefined;
  readonly circle?: OverlayCirclePx | null | undefined;
  readonly circleTestId?: string | undefined;
  readonly lasso?: readonly OverlayPointPx[] | null | undefined;
  readonly lassoTestId?: string | undefined;
  readonly paintBrush?: OverlayCirclePx | null | undefined;
};

/** Shared dashed/tinted overlay shapes for Box, Circle, Lasso, and Paint selection. */
export function SelectShapesOverlay(props: SelectShapesOverlayProps): ReactElement | null {
  const hasSvg =
    props.circle != null ||
    (props.lasso != null && props.lasso.length > 0) ||
    props.paintBrush != null;
  if (!props.box && !hasSvg) {
    return null;
  }
  const lassoPoints = props.lasso?.map((pt) => `${String(pt.x)},${String(pt.y)}`).join(' ');
  return (
    <>
      {props.box ? (
        <div
          className={`model-select-box${props.box.x2 < props.box.x1 ? ' model-select-box--crossing' : ''}`}
          data-testid={props.boxTestId ?? 'model-select-box'}
          data-mode={props.box.x2 < props.box.x1 ? 'crossing' : 'inside'}
          style={{
            left: Math.min(props.box.x1, props.box.x2),
            top: Math.min(props.box.y1, props.box.y2),
            width: Math.abs(props.box.x2 - props.box.x1),
            height: Math.abs(props.box.y2 - props.box.y1),
          }}
        />
      ) : null}
      {hasSvg ? (
        <svg className="select-shape-svg" aria-hidden="true">
          {props.circle ? (
            <circle
              className="select-shape-circle"
              data-testid={props.circleTestId ?? 'model-select-circle'}
              cx={props.circle.centerX}
              cy={props.circle.centerY}
              r={Math.max(1, props.circle.radiusPx)}
            />
          ) : null}
          {lassoPoints ? (
            <polygon
              className="select-shape-lasso"
              data-testid={props.lassoTestId ?? 'model-select-lasso'}
              points={lassoPoints}
            />
          ) : null}
          {props.paintBrush ? (
            <circle
              className="select-shape-brush"
              data-testid="select-paint-brush"
              cx={props.paintBrush.centerX}
              cy={props.paintBrush.centerY}
              r={Math.max(2, props.paintBrush.radiusPx)}
            />
          ) : null}
        </svg>
      ) : null}
    </>
  );
}
