import './scanPanels.css';
import type { ReactElement } from 'react';
import type { BasePlaneName } from '@3da/core';
import type {
  ScanAnalysisChromeProps,
  ScanAnalysisTab,
  ScanLegendStop,
} from '../scanAnalysisTypes';

const TABS: readonly { readonly id: ScanAnalysisTab; readonly label: string }[] = [
  { id: 'deviation', label: 'Dev' },
  { id: 'clearance', label: 'Clr' },
  { id: 'interference', label: 'Int' },
  { id: 'thickness', label: 'Wall' },
];

const PLANES: readonly BasePlaneName[] = ['XY', 'XZ', 'YZ'];

function LegendBar(props: { readonly stops: readonly ScanLegendStop[] }): ReactElement | null {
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

function AnalysisStatsSection(props: ScanAnalysisChromeProps): ReactElement | null {
  if (props.tab === 'deviation' && props.deviationResult) {
    const d = props.deviationResult;
    return (
      <>
        <div className="scan-panel__hint" data-testid="scan-analysis-sign">
          {d.signConvention}
        </div>
        <div className="scan-panel__hint" data-testid="scan-analysis-stats">
          Min {d.minMm.toFixed(2)} · Max {d.maxMm.toFixed(2)} · RMS {d.rmsMm.toFixed(2)} mm · In tol{' '}
          {d.withinTolPct.toFixed(0)}%
        </div>
        <LegendBar stops={d.legendStops} />
        {d.warning ? (
          <div className="scan-panel__error" data-testid="scan-analysis-warning">
            {d.warning}
          </div>
        ) : null}
      </>
    );
  }
  if ((props.tab === 'clearance' || props.tab === 'interference') && props.clearanceResult) {
    const c = props.clearanceResult;
    return (
      <>
        <div className="scan-panel__hint" data-testid="scan-analysis-stats">
          Hit {String(c.interferenceVertexCount)} · Low {String(c.lowClearanceVertexCount)} · Safe{' '}
          {String(c.safeVertexCount)} · Min {c.minClearanceMm.toFixed(2)} mm
          {c.bothClosed ? ` · Vol ~${c.estimatedIntersectionVolumeMm3.toFixed(1)} mm³` : ''}
        </div>
        <LegendBar stops={c.legendStops} />
        {c.warning ? (
          <div className="scan-panel__error" data-testid="scan-analysis-warning">
            {c.warning}
          </div>
        ) : null}
      </>
    );
  }
  if (props.tab === 'thickness' && props.thicknessResult) {
    const t = props.thicknessResult;
    return (
      <>
        <div className="scan-panel__hint" data-testid="scan-analysis-stats">
          Min {t.minThicknessMm.toFixed(2)} · Mean {t.meanThicknessMm.toFixed(2)} · Max{' '}
          {t.maxThicknessMm.toFixed(2)} mm · Thin {t.thinPct.toFixed(0)}%
        </div>
        <LegendBar stops={t.legendStops} />
        {t.warning ? (
          <div className="scan-panel__error" data-testid="scan-analysis-warning">
            {t.warning}
          </div>
        ) : null}
      </>
    );
  }
  return null;
}

function AnalysisSourceSection(props: ScanAnalysisChromeProps): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Source</span>
        <select
          className="scan-panel__input"
          style={{ width: '165px' }}
          data-testid="scan-analysis-source"
          value={props.sourceId ?? ''}
          onChange={(e) => {
            props.onChangeSourceId(e.target.value);
          }}
        >
          {props.sources.map((src) => (
            <option key={src.id} value={src.id}>
              {src.label}
            </option>
          ))}
        </select>
      </div>
      {props.tab !== 'thickness' ? (
        <div className="scan-panel__row">
          <span>Ref</span>
          <select
            className="scan-panel__input"
            style={{ width: '165px' }}
            data-testid="scan-analysis-target"
            value={props.targetId ?? ''}
            onChange={(e) => {
              props.onChangeTargetId(e.target.value);
            }}
          >
            {props.sources.map((src) => (
              <option key={src.id} value={src.id}>
                {src.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {props.selectionSets.length > 0 ? (
        <div className="scan-panel__row">
          <span>Region</span>
          <select
            className="scan-panel__input"
            style={{ width: '165px' }}
            data-testid="scan-analysis-region"
            value={props.regionSetId ?? ''}
            onChange={(e) => {
              props.onChangeRegionSetId(e.target.value || null);
            }}
          >
            <option value="">All triangles</option>
            {props.selectionSets.map((set) => (
              <option key={set.id} value={set.id}>
                {set.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
    </>
  );
}

function AnalysisParamControls(props: ScanAnalysisChromeProps): ReactElement {
  return (
    <>
      {props.tab === 'deviation' ? (
        <>
          <div className="scan-panel__row">
            <span>Tol (mm)</span>
            <input
              type="number"
              step={0.05}
              min={0.01}
              className="scan-panel__input"
              data-testid="scan-analysis-tol"
              value={props.toleranceMm}
              onChange={(e) => {
                const v = Number.parseFloat(e.target.value);
                if (Number.isFinite(v) && v >= 0.01) props.onChangeToleranceMm(v);
              }}
            />
          </div>
          <div className="scan-panel__row">
            <span>Palette</span>
            <div className="scan-panel__seg">
              {(['cb-diverging', 'high-contrast'] as const).map((pal) => (
                <button
                  key={pal}
                  type="button"
                  className={`scan-panel__segbtn${props.palette === pal ? ' scan-panel__segbtn--active' : ''}`}
                  data-testid={`scan-analysis-pal-${pal}`}
                  onClick={() => {
                    props.onChangePalette(pal);
                  }}
                >
                  {pal === 'cb-diverging' ? 'CB-Safe' : 'Hi-Con'}
                </button>
              ))}
            </div>
          </div>
        </>
      ) : null}
      {props.tab === 'clearance' || props.tab === 'interference' ? (
        <div className="scan-panel__row">
          <span>Target clr</span>
          <input
            type="number"
            step={0.05}
            min={0.01}
            className="scan-panel__input"
            data-testid="scan-analysis-clr"
            value={props.targetClearanceMm}
            onChange={(e) => {
              const v = Number.parseFloat(e.target.value);
              if (Number.isFinite(v) && v >= 0.01) props.onChangeTargetClearanceMm(v);
            }}
          />
        </div>
      ) : null}
      {props.tab === 'thickness' ? (
        <div className="scan-panel__row">
          <span>Min wall</span>
          <input
            type="number"
            step={0.2}
            min={0.1}
            className="scan-panel__input"
            data-testid="scan-analysis-minwall"
            value={props.minWallMm}
            onChange={(e) => {
              const v = Number.parseFloat(e.target.value);
              if (Number.isFinite(v) && v >= 0.1) props.onChangeMinWallMm(v);
            }}
          />
        </div>
      ) : null}
    </>
  );
}

function SectionCutControls(props: ScanAnalysisChromeProps): ReactElement {
  const cut = props.sectionCut;
  return (
    <>
      <div className="scan-panel__divider">Section Cut</div>
      <div className="scan-panel__row">
        <span>Cutaway</span>
        <div className="scan-panel__seg">
          <button
            type="button"
            className={`scan-panel__segbtn${cut.enabled ? ' scan-panel__segbtn--active' : ''}`}
            data-testid="scan-analysis-cut-on"
            onClick={() => {
              props.onChangeSectionCut({ ...cut, enabled: true });
            }}
          >
            On
          </button>
          <button
            type="button"
            className={`scan-panel__segbtn${!cut.enabled ? ' scan-panel__segbtn--active' : ''}`}
            data-testid="scan-analysis-cut-off"
            onClick={() => {
              props.onChangeSectionCut({ ...cut, enabled: false });
            }}
          >
            Off
          </button>
        </div>
      </div>
      {cut.enabled ? (
        <>
          <div className="scan-panel__row">
            <span>Plane</span>
            <div className="scan-panel__seg">
              {PLANES.map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`scan-panel__segbtn${cut.plane === p ? ' scan-panel__segbtn--active' : ''}`}
                  data-testid={`scan-analysis-cut-${p}`}
                  onClick={() => {
                    props.onChangeSectionCut({ ...cut, plane: p });
                  }}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
          <div className="scan-panel__row">
            <span>Offset {cut.offsetMm.toFixed(1)}</span>
            <input
              type="range"
              min={props.cutMinMm}
              max={props.cutMaxMm}
              step={0.5}
              value={cut.offsetMm}
              data-testid="scan-analysis-cut-offset"
              onChange={(e) => {
                props.onChangeSectionCut({ ...cut, offsetMm: Number.parseFloat(e.target.value) });
              }}
            />
          </div>
          <button
            type="button"
            className="scan-panel__btn"
            style={{ width: '100%' }}
            data-testid="scan-analysis-cut-flip"
            onClick={() => {
              props.onChangeSectionCut({ ...cut, flip: !cut.flip });
            }}
          >
            {cut.flip ? 'Flip Cut (Inverted)' : 'Flip Cut'}
          </button>
        </>
      ) : null}
    </>
  );
}

/** Non-destructive deviation, clearance, interference, and wall-thickness analysis panel (F6.1, F6.2). */
export function ScanAnalysisPanel(props: ScanAnalysisChromeProps): ReactElement {
  return (
    <aside className="scan-panel" data-testid="scan-analysis-panel" aria-label="Analyze Scan">
      <div className="scan-panel__hd">
        <span className="scan-panel__title">Scan · Analyze</span>
        <span className="scan-panel__sub">F6.1 / F6.2</span>
      </div>
      <div className="scan-panel__seg" style={{ marginBottom: '6px' }}>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`scan-panel__segbtn${props.tab === t.id ? ' scan-panel__segbtn--active' : ''}`}
            data-testid={`scan-analysis-tab-${t.id}`}
            onClick={() => {
              props.onChangeTab(t.id);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      <AnalysisSourceSection {...props} />
      <AnalysisParamControls {...props} />
      <AnalysisStatsSection {...props} />
      {props.error ? (
        <div className="scan-panel__error" data-testid="scan-analysis-error">
          {props.error}
        </div>
      ) : null}
      <SectionCutControls {...props} />
      <div className="scan-panel__actions">
        <button
          type="button"
          className={`scan-panel__btn${props.probeActive ? ' scan-panel__btn--primary' : ''}`}
          data-testid="scan-analysis-probe"
          onClick={props.onToggleProbe}
        >
          {props.probeActive ? 'Probing…' : 'Probe'}
        </button>
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-analysis-pin-worst"
          disabled={!props.hasActiveHeatmap}
          onClick={props.onPinWorst}
        >
          Pin Worst
        </button>
      </div>
      <div className="scan-panel__actions">
        <button type="button" className="scan-panel__btn" onClick={props.onOpenInParts}>
          Parts
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-analysis-clear"
          onClick={() => {
            props.onClearPins();
            props.onClearHeatmap();
          }}
        >
          Clear ({String(props.pinCount)})
        </button>
        <button type="button" className="scan-panel__btn" onClick={props.onClose}>
          Close
        </button>
      </div>
    </aside>
  );
}
