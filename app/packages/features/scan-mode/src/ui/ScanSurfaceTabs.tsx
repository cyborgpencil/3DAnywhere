import { useEffect, useState, type ReactElement } from 'react';
import type {
  ScanSurfaceChromeProps,
  ScanSurfaceKeepSide,
  ScanSurfaceTrimPlaneAxis,
  ScanThickenDirection,
} from '../scanSurfaceTypes';

export function SurfaceNumberInput(props: {
  readonly value: number;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly testId: string;
  readonly ariaLabel: string;
  readonly onCommit: (val: number) => void;
}): ReactElement {
  const [draft, setDraft] = useState(String(props.value));
  useEffect(() => {
    setDraft(String(props.value));
  }, [props.value]);
  const commit = () => {
    const n = Number.parseFloat(draft);
    if (!Number.isFinite(n)) {
      setDraft(String(props.value));
      return;
    }
    let next = n;
    if (props.min !== undefined) next = Math.max(props.min, next);
    if (props.max !== undefined) next = Math.min(props.max, next);
    props.onCommit(next);
    setDraft(String(next));
  };
  return (
    <input
      type="number"
      step={props.step ?? 0.1}
      min={props.min}
      max={props.max}
      aria-label={props.ariaLabel}
      className="scan-panel__input"
      data-testid={props.testId}
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value);
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
      }}
    />
  );
}

function SurfaceTargetSelect(props: {
  readonly testId: string;
  readonly selectedSurfaceId: string | null;
  readonly surfaceChoices: ScanSurfaceChromeProps['surfaceChoices'];
  readonly onSelect: (id: string) => void;
}): ReactElement {
  return (
    <div className="scan-panel__row">
      <span>Surface</span>
      <select
        className="scan-panel__select"
        data-testid={props.testId}
        value={props.selectedSurfaceId ?? ''}
        onChange={(e) => {
          props.onSelect(e.target.value);
        }}
      >
        {props.surfaceChoices.length === 0 ? <option value="">Fit a surface first</option> : null}
        {props.surfaceChoices.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function FitSourceSelect(props: ScanSurfaceChromeProps): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Source</span>
        <select
          className="scan-panel__select"
          data-testid="scan-surface-source"
          aria-label="Patch source"
          value={props.sourceMode}
          onChange={(e) => {
            props.onChangeSourceMode(e.target.value as 'selection' | 'sketch3d' | 'full');
          }}
        >
          <option value="full">Full scan</option>
          <option value="selection" disabled={props.selectionCount === 0}>
            Selection ({String(props.selectionCount)})
          </option>
          <option value="sketch3d" disabled={props.sketch3dChoices.length === 0}>
            3D Sketch
          </option>
        </select>
      </div>
      {props.sourceMode === 'sketch3d' && props.sketch3dChoices.length > 0 ? (
        <div className="scan-panel__row">
          <span>Loop</span>
          <select
            className="scan-panel__select"
            data-testid="scan-surface-source-sketch"
            value={props.sourceSketch3dId ?? props.sketch3dChoices[0]?.id ?? ''}
            onChange={(e) => {
              props.onChangeSourceSketch3d(e.target.value || null);
            }}
          >
            {props.sketch3dChoices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
    </>
  );
}

function FitNumericControls(props: ScanSurfaceChromeProps): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Smooth ({String(props.smoothness)})</span>
        <input
          type="range"
          min={0}
          max={100}
          data-testid="scan-surface-smoothness"
          value={props.smoothness}
          onChange={(e) => {
            props.onChangeSmoothness(Number(e.target.value));
          }}
        />
      </div>
      <label className="scan-panel__row" style={{ cursor: 'pointer' }}>
        <span>Auto grid until P95 ≤ tol</span>
        <input
          type="checkbox"
          data-testid="scan-surface-autofit"
          checked={props.autoFit}
          onChange={(e) => {
            props.onChangeAutoFit(e.target.checked);
          }}
        />
      </label>
      <div className="scan-panel__row">
        <span>Target tol (mm)</span>
        <SurfaceNumberInput
          value={props.targetTolMm}
          min={0.01}
          step={0.05}
          testId="scan-surface-tol"
          ariaLabel="Target tolerance mm"
          onCommit={props.onChangeTargetTol}
        />
      </div>
      <div className="scan-panel__row">
        <span>Extension (%)</span>
        <SurfaceNumberInput
          value={props.extensionPct}
          min={0}
          max={40}
          step={5}
          testId="scan-surface-ext"
          ariaLabel="Patch extension percent"
          onCommit={props.onChangeExtensionPct}
        />
      </div>
    </>
  );
}

export function FitPatchTab(props: ScanSurfaceChromeProps): ReactElement {
  const m = props.lastFitMetrics;
  return (
    <>
      <FitSourceSelect {...props} />
      <FitNumericControls {...props} />
      {m ? (
        <div
          className="scan-panel__value"
          data-testid="scan-surface-fit-metrics"
          style={{ width: '100%', textAlign: 'center', margin: '6px 0' }}
        >
          {String(m.gridU)}×{String(m.gridV)} | P95: {m.p95Mm.toFixed(2)} mm |{' '}
          {m.withinTolPct.toFixed(0)}%
        </div>
      ) : null}
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-surface-preview-fit"
          disabled={!props.activeScanHasMesh || props.busy}
          onClick={props.onPreviewFit}
        >
          Preview
        </button>
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-surface-create"
          disabled={!props.activeScanHasMesh || props.busy}
          onClick={props.onCreateSurface}
        >
          Create Surface
        </button>
      </div>
    </>
  );
}

function TrimSourceFields(props: ScanSurfaceChromeProps): ReactElement {
  if (props.trimMode === 'sketch-loop') {
    return (
      <div className="scan-panel__row">
        <span>3D Sketch</span>
        <select
          className="scan-panel__select"
          data-testid="scan-surface-trim-sketch"
          value={props.trimSketch3dId ?? props.sketch3dChoices[0]?.id ?? ''}
          onChange={(e) => {
            props.onChangeTrimSketch3d(e.target.value || null);
          }}
        >
          {props.sketch3dChoices.length === 0 ? (
            <option value="">Create 3D sketch first</option>
          ) : null}
          {props.sketch3dChoices.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
    );
  }
  return (
    <>
      <div className="scan-panel__row">
        <span>Axis</span>
        <select
          className="scan-panel__select"
          data-testid="scan-surface-trim-axis"
          value={props.trimPlaneAxis}
          onChange={(e) => {
            props.onChangeTrimPlaneAxis(e.target.value as ScanSurfaceTrimPlaneAxis);
          }}
        >
          <option value="XY">XY</option>
          <option value="XZ">XZ</option>
          <option value="YZ">YZ</option>
        </select>
      </div>
      <div className="scan-panel__row">
        <span>Offset (mm)</span>
        <SurfaceNumberInput
          value={props.trimPlaneOffsetMm}
          step={1}
          testId="scan-surface-trim-offset"
          ariaLabel="Trim plane offset mm"
          onCommit={props.onChangeTrimPlaneOffset}
        />
      </div>
    </>
  );
}

function TrimKeepAndSmoothRows(props: ScanSurfaceChromeProps): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Keep</span>
        <div className="scan-panel__seg">
          {(['inside', 'outside'] as readonly ScanSurfaceKeepSide[]).map((side) => (
            <button
              key={side}
              type="button"
              className={`scan-panel__segbtn${props.keepSide === side ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-surface-keep-${side}`}
              onClick={() => {
                props.onChangeKeepSide(side);
              }}
            >
              {side === 'inside' ? 'Inside' : 'Outside'}
            </button>
          ))}
        </div>
      </div>
      <div className="scan-panel__row">
        <span>Smooth iters</span>
        <SurfaceNumberInput
          value={props.smoothBoundaryIters}
          min={0}
          max={8}
          step={1}
          testId="scan-surface-trim-smooth"
          ariaLabel="Boundary smooth iterations"
          onCommit={props.onChangeSmoothBoundaryIters}
        />
      </div>
    </>
  );
}

export function TrimSurfaceTab(props: ScanSurfaceChromeProps): ReactElement {
  return (
    <>
      <SurfaceTargetSelect
        testId="scan-surface-target"
        selectedSurfaceId={props.selectedSurfaceId}
        surfaceChoices={props.surfaceChoices}
        onSelect={props.onSelectSurface}
      />
      <div className="scan-panel__row">
        <span>Trim by</span>
        <div className="scan-panel__seg">
          <button
            type="button"
            className={`scan-panel__segbtn${props.trimMode === 'sketch-loop' ? ' scan-panel__segbtn--active' : ''}`}
            data-testid="scan-surface-trim-loop"
            onClick={() => {
              props.onChangeTrimMode('sketch-loop');
            }}
          >
            3D Loop
          </button>
          <button
            type="button"
            className={`scan-panel__segbtn${props.trimMode === 'plane' ? ' scan-panel__segbtn--active' : ''}`}
            data-testid="scan-surface-trim-plane"
            onClick={() => {
              props.onChangeTrimMode('plane');
            }}
          >
            Plane
          </button>
        </div>
      </div>
      <TrimSourceFields {...props} />
      <TrimKeepAndSmoothRows {...props} />
      {props.lastTrimInfo?.warning ? (
        <div className="scan-panel__error" data-testid="scan-surface-trim-warning">
          {props.lastTrimInfo.warning}
        </div>
      ) : null}
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-surface-apply-trim"
          disabled={!props.selectedSurfaceId || props.busy}
          onClick={props.onApplyTrim}
        >
          Apply Trim
        </button>
      </div>
    </>
  );
}

function ThickenControls(props: ScanSurfaceChromeProps): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Offset gap (mm)</span>
        <SurfaceNumberInput
          value={props.offsetMm}
          step={0.1}
          testId="scan-surface-offset-mm"
          ariaLabel="Offset gap mm"
          onCommit={props.onChangeOffsetMm}
        />
      </div>
      <div className="scan-panel__row">
        <span>Thickness (mm)</span>
        <SurfaceNumberInput
          value={props.thicknessMm}
          min={0.1}
          step={0.2}
          testId="scan-surface-thickness-mm"
          ariaLabel="Thickness mm"
          onCommit={props.onChangeThicknessMm}
        />
      </div>
      <div className="scan-panel__row">
        <span>Dir</span>
        <div className="scan-panel__seg">
          {(['outside', 'inside', 'both'] as readonly ScanThickenDirection[]).map((dir) => (
            <button
              key={dir}
              type="button"
              className={`scan-panel__segbtn${props.direction === dir ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-surface-dir-${dir}`}
              onClick={() => {
                props.onChangeDirection(dir);
              }}
            >
              {dir === 'outside' ? 'Out' : dir === 'inside' ? 'In' : 'Both'}
            </button>
          ))}
        </div>
      </div>
      <div className="scan-panel__row">
        <span>Smooth iters</span>
        <SurfaceNumberInput
          value={props.smoothOffsetIters}
          min={0}
          max={6}
          step={1}
          testId="scan-surface-smooth-offset"
          ariaLabel="Offset smoothing iterations"
          onCommit={props.onChangeSmoothOffsetIters}
        />
      </div>
    </>
  );
}

export function ThickenSurfaceTab(props: ScanSurfaceChromeProps): ReactElement {
  const info = props.lastThickenInfo;
  return (
    <>
      <SurfaceTargetSelect
        testId="scan-surface-thicken-target"
        selectedSurfaceId={props.selectedSurfaceId}
        surfaceChoices={props.surfaceChoices}
        onSelect={props.onSelectSurface}
      />
      <ThickenControls {...props} />
      {info ? (
        <div
          className="scan-panel__value"
          data-testid="scan-surface-thicken-status"
          style={{
            width: '100%',
            textAlign: 'center',
            margin: '6px 0',
            color: info.watertight && info.invertedCount === 0 ? '#7ee8ea' : '#ff9b9d',
          }}
        >
          {info.watertight ? 'Watertight' : 'Open'} | {String(info.invertedCount)} flipped |{' '}
          {info.minThicknessMm.toFixed(2)} mm
        </div>
      ) : null}
      {info?.warning ? (
        <div className="scan-panel__error" data-testid="scan-surface-thicken-warning">
          {info.warning}
        </div>
      ) : null}
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-surface-flip-dir"
          onClick={props.onFlipDirection}
        >
          Flip
        </button>
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-surface-preview-thicken"
          disabled={!props.selectedSurfaceId || props.busy}
          onClick={props.onPreviewThicken}
        >
          Preview
        </button>
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-surface-create-solid"
          disabled={!props.selectedSurfaceId || props.busy}
          onClick={props.onCreateSolid}
        >
          Solid
        </button>
      </div>
    </>
  );
}
