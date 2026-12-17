import type { ReactElement } from 'react';
import type { PhotoTraceContourMode } from '../photoTraceTypes';
import { PhotoTraceAiSection } from './PhotoTraceAiSection';
import { PhotoTraceCurveSection } from './PhotoTraceCurveSection';
import type { PhotoTraceSessionApi } from './usePhotoTraceSession';

function TraceFilterSliders({ session }: { readonly session: PhotoTraceSessionApi }): ReactElement {
  const { params } = session;
  return (
    <>
      <label className="ptr-field">
        <span className="ptr-field__row">
          <span>Threshold</span>
          <span>{String(params.thresholdPct)}%</span>
        </span>
        <input
          className="ptr-range"
          type="range"
          min={5}
          max={95}
          data-testid="photo-trace-threshold"
          value={params.thresholdPct}
          onChange={(e) => {
            session.updateParams({ thresholdPct: Number(e.target.value) });
          }}
        />
      </label>
      <label className="ptr-field">
        <span className="ptr-field__row">
          <span>Contrast</span>
          <span>
            {params.contrastPct >= 0
              ? `+${String(params.contrastPct)}%`
              : `${String(params.contrastPct)}%`}
          </span>
        </span>
        <input
          className="ptr-range"
          type="range"
          min={-50}
          max={80}
          data-testid="photo-trace-contrast"
          value={params.contrastPct}
          onChange={(e) => {
            session.updateParams({ contrastPct: Number(e.target.value) });
          }}
        />
      </label>
      <label className="ptr-check">
        <input
          type="checkbox"
          data-testid="photo-trace-invert"
          checked={params.invert}
          onChange={(e) => {
            session.updateParams({ invert: e.target.checked });
          }}
        />
        <span>Invert light / dark</span>
      </label>
    </>
  );
}

function TraceSummaryAndActions({
  session,
  onAddToDraw,
  onExportSvg,
}: {
  readonly session: PhotoTraceSessionApi;
  readonly onAddToDraw: () => void;
  readonly onExportSvg: () => void;
}): ReactElement {
  const { result } = session;
  const canOutput = result !== null && result.paths.length > 0;
  return (
    <>
      <div className="ptr-readout" data-testid="photo-trace-summary">
        {result ? (
          <>
            <strong>
              {String(result.paths.length)} paths ({String(result.outsideCount)} out,{' '}
              {String(result.insideCount)} in, {String(result.centerlineCount)} center)
            </strong>
            <div>
              Span: {result.spanWidthMm.toFixed(1)} × {result.spanHeightMm.toFixed(1)} mm |{' '}
              {String(result.nodeCount)} nodes
            </div>
          </>
        ) : (
          <span>Rectify first to extract 1:1 contours.</span>
        )}
      </div>
      <div className="ptr-row">
        <button
          type="button"
          className="ptr-btn ptr-btn--primary"
          data-testid="photo-trace-apply-draw-btn"
          disabled={!canOutput}
          title={canOutput ? 'Insert 1:1 mm sketch entities into active Draw sketch' : 'No paths'}
          onClick={onAddToDraw}
        >
          Add to Draw
        </button>
        <button
          type="button"
          className="ptr-btn"
          data-testid="photo-trace-export-svg-btn"
          disabled={!canOutput}
          title={canOutput ? 'Download clean 1:1 mm SVG' : 'No paths'}
          onClick={onExportSvg}
        >
          Export 1:1 SVG
        </button>
      </div>
      <button
        type="button"
        className="ptr-btn"
        style={{ width: '100%' }}
        data-testid="photo-trace-back-cal-btn"
        onClick={() => {
          session.setStep('calibrate');
        }}
      >
        Back to Calibrate
      </button>
    </>
  );
}

/** Step 3 controls for threshold, contrast, contour mode, simplification, and 1:1 export. */
export function TraceControlsSection({
  session,
  onAddToDraw,
  onExportSvg,
}: {
  readonly session: PhotoTraceSessionApi;
  readonly onAddToDraw: () => void;
  readonly onExportSvg: () => void;
}): ReactElement {
  const { params, result } = session;
  return (
    <>
      <h3 className="ptr-step">3 Trace</h3>
      <PhotoTraceAiSection
        params={params}
        updateParams={session.updateParams}
        ai={session.ai}
        confidencePct={result?.aiConfidencePct ?? null}
      />
      <TraceFilterSliders session={session} />
      <PhotoTraceCurveSection params={params} updateParams={session.updateParams} result={result} />
      <div className="ptr-grid2">
        {(
          [
            ['outside', 'Outside'],
            ['inside', 'Inside'],
            ['all', 'All'],
            ['centerline', 'Centerline'],
          ] as readonly [PhotoTraceContourMode, string][]
        ).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            className={`ptr-btn${params.contourMode === mode ? ' ptr-btn--active' : ''}`}
            data-testid={`photo-trace-mode-${mode}`}
            onClick={() => {
              session.updateParams({ contourMode: mode });
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <label className="ptr-field">
        <span className="ptr-field__row">
          <span>Simplify</span>
          <span>{params.simplifyMm.toFixed(2)} mm</span>
        </span>
        <input
          className="ptr-range"
          type="range"
          min={0.05}
          max={2.0}
          step={0.05}
          data-testid="photo-trace-simplify"
          value={params.simplifyMm}
          onChange={(e) => {
            session.updateParams({ simplifyMm: Number(e.target.value) });
          }}
        />
      </label>
      <TraceSummaryAndActions
        session={session}
        onAddToDraw={onAddToDraw}
        onExportSvg={onExportSvg}
      />
    </>
  );
}
