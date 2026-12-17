import type { ReactElement } from 'react';
import type { PhotoTraceParams, PhotoTraceResult } from '../photoTraceTypes';

/** CAD primitive curve-fitting mode & tolerance controls (`circle`, `arc`, `line`, `spline`). */
export function PhotoTraceCurveSection({
  params,
  updateParams,
  result,
}: {
  readonly params: PhotoTraceParams;
  readonly updateParams: (patch: Partial<PhotoTraceParams>) => void;
  readonly result: PhotoTraceResult | null;
}): ReactElement {
  return (
    <>
      <div className="ptr-row">
        <button
          type="button"
          className={`ptr-btn${params.curveFitMode === 'cad' ? ' ptr-btn--active' : ''}`}
          data-testid="photo-trace-fit-cad"
          onClick={() => {
            updateParams({ curveFitMode: 'cad' });
          }}
        >
          CAD curves
        </button>
        <button
          type="button"
          className={`ptr-btn${params.curveFitMode === 'polyline' ? ' ptr-btn--active' : ''}`}
          data-testid="photo-trace-fit-polyline"
          onClick={() => {
            updateParams({ curveFitMode: 'polyline' });
          }}
        >
          Polyline
        </button>
      </div>
      {params.curveFitMode === 'cad' ? (
        <label className="ptr-field">
          <span className="ptr-field__row">
            <span>Curve tolerance</span>
            <span>{params.curveToleranceMm.toFixed(2)} mm</span>
          </span>
          <input
            className="ptr-range"
            type="range"
            min={0.1}
            max={1.2}
            step={0.05}
            data-testid="photo-trace-curve-tol"
            value={params.curveToleranceMm}
            onChange={(e) => {
              updateParams({ curveToleranceMm: Number(e.target.value) });
            }}
          />
        </label>
      ) : null}
      {result ? (
        <div className="ptr-meta" data-testid="photo-trace-primitives-summary">
          CAD: {String(result.lineCount)} lines | {String(result.arcCount)} arcs |{' '}
          {String(result.circleCount)} circles | {String(result.splineCount)} splines
        </div>
      ) : null}
    </>
  );
}
