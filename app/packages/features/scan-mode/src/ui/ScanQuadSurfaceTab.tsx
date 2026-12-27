import type { ReactElement } from 'react';
import type { QuadSymmetryAxis } from '../scanQuadFreeform';
import type { Scan3DSnapMode, ScanSurfaceP1ChromeProps } from '../scanSurfaceTypes';
import { SurfaceNumberInput } from './ScanSurfaceTabs';

function QuadOptionRows(props: { readonly p1: ScanSurfaceP1ChromeProps }): ReactElement {
  const { p1 } = props;
  return (
    <>
      <div className="scan-panel__row">
        <span>Snap</span>
        <div className="scan-panel__seg">
          {(['closest', 'normal-ray', 'off'] as readonly Scan3DSnapMode[]).map((m) => (
            <button
              key={m}
              type="button"
              className={`scan-panel__segbtn${p1.quadSnapMode === m ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-quad-snap-${m}`}
              onClick={() => {
                p1.onChangeQuadSnapMode(m);
              }}
            >
              {m === 'closest' ? 'Close' : m === 'normal-ray' ? 'Ray' : 'Off'}
            </button>
          ))}
        </div>
      </div>
      <div className="scan-panel__row">
        <span>Sym</span>
        <div className="scan-panel__seg">
          {(['none', 'X', 'Y', 'Z'] as readonly QuadSymmetryAxis[]).map((ax) => (
            <button
              key={ax}
              type="button"
              className={`scan-panel__segbtn${p1.quadSymmetry === ax ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-quad-sym-${ax}`}
              onClick={() => {
                p1.onChangeQuadSymmetry(ax);
              }}
            >
              {ax === 'none' ? 'Off' : ax}
            </button>
          ))}
        </div>
      </div>
      <div className="scan-panel__row">
        <span>Subdiv</span>
        <div className="scan-panel__seg">
          {([1, 2, 3] as const).map((lv) => (
            <button
              key={lv}
              type="button"
              className={`scan-panel__segbtn${p1.quadSubdiv === lv ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-quad-subdiv-${String(lv)}`}
              onClick={() => {
                p1.onChangeQuadSubdiv(lv);
              }}
            >
              {String(lv)}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

/** F4.4 Manual Quad Freeform Surface tab (Catmull-Clark cage, creases, symmetry, snapping). */
export function ScanQuadSurfaceTab(props: {
  readonly p1: ScanSurfaceP1ChromeProps;
  readonly activeScanHasMesh: boolean;
  readonly busy: boolean;
}): ReactElement {
  const { p1, activeScanHasMesh, busy } = props;
  const info = p1.quadEval;
  return (
    <div data-testid="scan-quad-surface-tab">
      <QuadOptionRows p1={p1} />
      <div className="scan-panel__row">
        <span>Extrude (mm)</span>
        <SurfaceNumberInput
          value={p1.quadExtrudeMm}
          min={0.5}
          max={100}
          step={1}
          testId="scan-quad-extrude-mm"
          ariaLabel="Quad edge extrude distance mm"
          onCommit={p1.onChangeQuadExtrudeMm}
        />
      </div>
      {p1.quadCageSummary ? (
        <div
          className="scan-panel__value"
          data-testid="scan-quad-readout"
          style={{ width: '100%', textAlign: 'center', margin: '6px 0' }}
        >
          {String(p1.quadCageSummary.faceCount)}q · {String(p1.quadCageSummary.creaseCount)} cr
          {info ? ` · ${String(info.triangleCount)} tris · RMS ${info.rmsMm.toFixed(2)} mm` : ''}
        </div>
      ) : null}
      <div className="scan-panel__actions" style={{ flexWrap: 'wrap' }}>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-quad-seed"
          disabled={!activeScanHasMesh || busy}
          onClick={p1.onSeedQuad}
        >
          Seed 4-Pt
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-quad-extrude"
          disabled={!p1.quadCageSummary || busy}
          onClick={p1.onExtrudeQuadEdge}
        >
          Extrude
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-quad-crease"
          disabled={!p1.quadCageSummary || busy}
          onClick={p1.onToggleQuadCrease}
        >
          Crease
        </button>
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-quad-commit"
          disabled={!p1.quadCageSummary || busy}
          onClick={p1.onCommitQuadSurface}
        >
          Commit
        </button>
      </div>
    </div>
  );
}
