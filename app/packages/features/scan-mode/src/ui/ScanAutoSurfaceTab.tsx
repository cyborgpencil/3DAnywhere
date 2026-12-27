import type { ReactElement } from 'react';
import type { AutoSurfaceDensity } from '../scanAutoSurface';
import type { ScanSurfaceP1ChromeProps } from '../scanSurfaceTypes';
import { SurfaceNumberInput } from './ScanSurfaceTabs';

function AutoDensityControls(props: {
  readonly p1: ScanSurfaceP1ChromeProps;
  readonly selectionCount: number;
}): ReactElement {
  const { p1, selectionCount } = props;
  return (
    <>
      <div className="scan-panel__row">
        <span>Source</span>
        <select
          className="scan-panel__select"
          data-testid="scan-auto-source"
          aria-label="Auto surface source"
          value={p1.autoUseSelection && selectionCount > 0 ? 'selection' : 'full'}
          onChange={(e) => {
            p1.onChangeAutoUseSelection(e.target.value === 'selection');
          }}
        >
          <option value="full">Full scan</option>
          <option value="selection" disabled={selectionCount === 0}>
            Selection ({String(selectionCount)})
          </option>
        </select>
      </div>
      <div className="scan-panel__row">
        <span>Density</span>
        <div className="scan-panel__seg">
          {(['coarse', 'medium', 'fine'] as readonly AutoSurfaceDensity[]).map((d) => (
            <button
              key={d}
              type="button"
              className={`scan-panel__segbtn${p1.autoDensity === d ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-auto-density-${d}`}
              onClick={() => {
                p1.onChangeAutoDensity(d);
              }}
            >
              {d === 'coarse' ? 'Coarse' : d === 'medium' ? 'Med' : 'Fine'}
            </button>
          ))}
        </div>
      </div>
      <div className="scan-panel__row">
        <span>Target tol (mm)</span>
        <SurfaceNumberInput
          value={p1.autoTargetTolMm}
          min={0.01}
          max={5}
          step={0.05}
          testId="scan-auto-tol"
          ariaLabel="Auto surface target tolerance mm"
          onCommit={p1.onChangeAutoTargetTolMm}
        />
      </div>
    </>
  );
}

/** F4.5 Basic Automatic Surfacing tab with density presets and Edit in Quad handoff. */
export function ScanAutoSurfaceTab(props: {
  readonly p1: ScanSurfaceP1ChromeProps;
  readonly activeScanHasMesh: boolean;
  readonly selectionCount: number;
  readonly busy: boolean;
}): ReactElement {
  const { p1, activeScanHasMesh, selectionCount, busy } = props;
  const res = p1.autoResult;
  return (
    <div data-testid="scan-auto-surface-tab">
      <AutoDensityControls p1={p1} selectionCount={selectionCount} />
      {res ? (
        <div
          className="scan-panel__value"
          data-testid="scan-auto-readout"
          style={{ width: '100%', textAlign: 'center', margin: '6px 0' }}
        >
          {String(res.gridU)}×{String(res.gridV)} · {String(res.quadCount)}q · RMS{' '}
          {res.rmsMm.toFixed(2)} · P95 {res.p95Mm.toFixed(2)} mm
        </div>
      ) : null}
      <div className="scan-panel__actions" style={{ flexWrap: 'wrap' }}>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-auto-preview"
          disabled={!activeScanHasMesh || busy}
          onClick={p1.onPreviewAutoSurface}
        >
          Preview
        </button>
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-auto-accept"
          disabled={!activeScanHasMesh || busy}
          onClick={p1.onAcceptAutoSurface}
        >
          Accept
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-auto-edit-quad"
          disabled={!res || busy}
          onClick={p1.onEditAutoInQuad}
        >
          Edit in Quad
        </button>
      </div>
    </div>
  );
}
