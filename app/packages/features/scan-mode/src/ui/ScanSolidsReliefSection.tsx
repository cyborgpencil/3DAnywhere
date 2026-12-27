import type { ReactElement } from 'react';
import type { ScanSolidsChromeProps, ScanSolidsP1ChromeSlice } from '../scanSolidTypes';
import { ScanDraftNumberInput } from './ScanDraftNumberInput';

function ReliefModeBar(x: ScanSolidsP1ChromeSlice): ReactElement {
  return (
    <div className="scan-panel__seg" role="group" aria-label="Relief field mode">
      <button
        type="button"
        className={`scan-panel__segbtn${x.reliefMode === 'gap' ? ' scan-panel__segbtn--active' : ''}`}
        data-testid="scan-relief-mode-gap"
        onClick={() => {
          x.onChangeReliefMode('gap');
        }}
      >
        Gap
      </button>
      <button
        type="button"
        className={`scan-panel__segbtn${x.reliefMode === 'thickness' ? ' scan-panel__segbtn--active' : ''}`}
        data-testid="scan-relief-mode-thickness"
        onClick={() => {
          x.onChangeReliefMode('thickness');
        }}
      >
        Thickness
      </button>
      <button
        type="button"
        className={`scan-panel__segbtn${x.reliefBrushActive ? ' scan-panel__segbtn--active' : ''}`}
        data-testid="scan-relief-brush-toggle"
        onClick={x.onToggleReliefBrush}
      >
        {x.reliefBrushActive ? 'Brush ON' : 'Paint'}
      </button>
    </div>
  );
}

function ReliefNumericFields(x: ScanSolidsP1ChromeSlice): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Radius (mm)</span>
        <ScanDraftNumberInput
          value={x.reliefRadiusMm}
          min={1}
          max={100}
          ariaLabel="Relief brush radius mm"
          testId="scan-relief-radius"
          onCommit={x.onChangeReliefRadius}
        />
      </div>
      <div className="scan-panel__row">
        <span>Delta (mm)</span>
        <ScanDraftNumberInput
          value={x.reliefDeltaMm}
          min={-10}
          max={20}
          step={0.1}
          ariaLabel="Relief delta mm"
          testId="scan-relief-delta"
          onCommit={x.onChangeReliefDelta}
        />
      </div>
      <div className="scan-panel__row">
        <span>Base gap</span>
        <ScanDraftNumberInput
          value={x.reliefBaseOffsetMm}
          min={-20}
          max={20}
          step={0.1}
          ariaLabel="Base offset gap mm"
          testId="scan-relief-base-gap"
          onCommit={x.onChangeReliefBaseOffset}
        />
      </div>
      <div className="scan-panel__row">
        <span>Base wall</span>
        <ScanDraftNumberInput
          value={x.reliefBaseThicknessMm}
          min={0.4}
          max={50}
          step={0.1}
          ariaLabel="Base wall thickness mm"
          testId="scan-relief-base-thick"
          onCommit={x.onChangeReliefBaseThickness}
        />
      </div>
      <div className="scan-panel__row">
        <span>Min wall</span>
        <ScanDraftNumberInput
          value={x.reliefMinThicknessMm}
          min={0.2}
          max={20}
          step={0.1}
          ariaLabel="Minimum wall thickness mm"
          testId="scan-relief-min-thick"
          onCommit={x.onChangeReliefMinThickness}
        />
      </div>
      <div className="scan-panel__row">
        <span>Smooth</span>
        <ScanDraftNumberInput
          value={x.reliefSmoothIters}
          min={0}
          max={24}
          ariaLabel="Laplacian smooth passes"
          testId="scan-relief-smooth"
          onCommit={x.onChangeReliefSmoothIters}
        />
      </div>
    </>
  );
}

function ReliefLegendBar(x: ScanSolidsP1ChromeSlice): ReactElement | null {
  if (x.reliefLegendStops.length === 0) return null;
  const grad = `linear-gradient(90deg, ${x.reliefLegendStops.map((s) => s.colorHex).join(', ')})`;
  return (
    <div style={{ margin: '6px 0' }} data-testid="scan-relief-legend">
      <div
        style={{
          height: '8px',
          borderRadius: '4px',
          background: grad,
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
        {x.reliefLegendStops.map((s) => (
          <span key={s.valueLabel}>{s.valueLabel}</span>
        ))}
      </div>
    </div>
  );
}

/** F5.3 — Scan Solids `Relief` tab for variable offset & local pressure relief. */
export function SolidsReliefTabFields(props: ScanSolidsChromeProps): ReactElement | null {
  const x = props.p1;
  if (!x) return null;
  return (
    <>
      {ReliefModeBar(x)}
      {ReliefNumericFields(x)}
      <div className="scan-panel__actions" style={{ marginTop: '4px' }}>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-relief-add-zone"
          onClick={x.onAddCenterReliefZone}
        >
          + Add Zone
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-relief-clear-zones"
          disabled={x.reliefZones.length === 0}
          onClick={x.onClearReliefZones}
        >
          Clear ({String(x.reliefZones.length)})
        </button>
      </div>
      {ReliefLegendBar(x)}
      {x.reliefPreviewStats ? (
        <div className="scan-panel__badge" data-testid="scan-relief-stats">
          {x.reliefPreviewStats}
        </div>
      ) : null}
    </>
  );
}
