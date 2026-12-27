import type { ReactElement } from 'react';
import type {
  ScanAnalysisChromeProps,
  ScanAnalysisQualitySlice,
  ScanLegendStop,
} from '../scanAnalysisTypes';
import { ScanDraftNumberInput } from './ScanDraftNumberInput';

function QualityLegendBar(props: {
  readonly stops: readonly ScanLegendStop[];
}): ReactElement | null {
  if (props.stops.length === 0) return null;
  const gradient = `linear-gradient(90deg, ${props.stops.map((s) => s.colorHex).join(', ')})`;
  return (
    <div style={{ margin: '6px 0' }} data-testid="scan-analysis-legend">
      <div
        style={{
          height: '8px',
          borderRadius: '4px',
          background: gradient,
          border: '1px solid rgba(255,255,255,0.22)',
        }}
      />
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: '10px',
          marginTop: '2px',
          color: 'var(--color-text-muted)',
        }}
      >
        {props.stops.map((s) => (
          <span key={s.valueLabel}>{s.valueLabel}</span>
        ))}
      </div>
    </div>
  );
}

function ZebraFields(q: ScanAnalysisQualitySlice): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Stripes</span>
        <ScanDraftNumberInput
          testId="scan-analysis-zebra-stripes"
          ariaLabel="Zebra stripe count"
          value={q.zebraStripeCount}
          min={2}
          max={48}
          onCommit={q.onChangeZebraStripeCount}
        />
      </div>
      <div className="scan-panel__row">
        <span>Angle (°)</span>
        <ScanDraftNumberInput
          testId="scan-analysis-zebra-angle"
          ariaLabel="Zebra stripe angle deg"
          value={q.zebraAngleDeg}
          min={-90}
          max={90}
          onCommit={q.onChangeZebraAngleDeg}
        />
      </div>
      <div className="scan-panel__row">
        <span>Crease (°)</span>
        <ScanDraftNumberInput
          testId="scan-analysis-zebra-crease"
          ariaLabel="G1 crease angle threshold deg"
          value={q.zebraCreaseDeg}
          min={1}
          max={89}
          onCommit={q.onChangeZebraCreaseDeg}
        />
      </div>
    </>
  );
}

function DirectionRow(q: ScanAnalysisQualitySlice): ReactElement {
  return (
    <div className="scan-panel__row">
      <span>Direction</span>
      <div style={{ display: 'flex', gap: '4px' }}>
        <select
          className="scan-panel__input"
          style={{ width: '115px' }}
          data-testid="scan-analysis-dir"
          value={q.directionId}
          onChange={(e) => {
            q.onChangeDirectionId(e.target.value);
          }}
        >
          {q.directionChoices.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={`scan-panel__segbtn${q.directionFlip ? ' scan-panel__segbtn--active' : ''}`}
          data-testid="scan-analysis-dir-flip"
          onClick={q.onToggleDirectionFlip}
        >
          Flip
        </button>
      </div>
    </div>
  );
}

/** F6.6 — Controls & legend for Zebra, Curvature, Draft, Undercut, and Overhang analysis. */
export function ScanAnalysisQualitySection(props: ScanAnalysisChromeProps): ReactElement | null {
  const q = props.quality;
  if (!q) return null;
  const needsDir = props.tab === 'draft' || props.tab === 'undercut' || props.tab === 'overhang';
  return (
    <>
      {props.tab === 'zebra' ? ZebraFields(q) : null}
      {props.tab === 'curvature' ? (
        <div className="scan-panel__row">
          <span>Metric</span>
          <div className="scan-panel__seg">
            {(['mean', 'gaussian'] as const).map((m) => (
              <button
                key={m}
                type="button"
                className={`scan-panel__segbtn${q.curvatureMode === m ? ' scan-panel__segbtn--active' : ''}`}
                data-testid={`scan-analysis-curv-${m}`}
                onClick={() => {
                  q.onChangeCurvatureMode(m);
                }}
              >
                {m === 'mean' ? 'Mean' : 'Gauss'}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {needsDir ? DirectionRow(q) : null}
      {props.tab === 'draft' ? (
        <div className="scan-panel__row">
          <span>Draft (°)</span>
          <ScanDraftNumberInput
            testId="scan-analysis-draft-thresh"
            ariaLabel="Draft threshold deg"
            value={q.draftThresholdDeg}
            min={0.1}
            max={45}
            step={0.5}
            onCommit={q.onChangeDraftThresholdDeg}
          />
        </div>
      ) : null}
      {props.tab === 'overhang' ? (
        <div className="scan-panel__row">
          <span>Limit (°)</span>
          <ScanDraftNumberInput
            testId="scan-analysis-overhang-thresh"
            ariaLabel="Overhang threshold deg"
            value={q.overhangThresholdDeg}
            min={5}
            max={85}
            step={1}
            onCommit={q.onChangeOverhangThresholdDeg}
          />
        </div>
      ) : null}
      {q.summaryText ? (
        <div className="scan-panel__hint" data-testid="scan-analysis-stats">
          {q.summaryText}
        </div>
      ) : null}
      <QualityLegendBar stops={q.legendStops} />
    </>
  );
}
