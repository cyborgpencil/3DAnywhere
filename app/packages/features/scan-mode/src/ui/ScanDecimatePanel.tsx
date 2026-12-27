import './scanPanels.css';
import type { ReactElement } from 'react';
import type { ScanNode } from '@3da/core';
import type { ScanDecimatePreset } from '../scanMeshopt';
import type { ScanWorkerDeviation } from '../scanTypes';

export type ScanDecimatePanelProps = {
  readonly mode: 'decimate' | 'remesh';
  readonly scan: ScanNode;
  readonly targetCount: number;
  readonly targetEdgeMm: number;
  readonly preset?: ScanDecimatePreset | undefined;
  readonly toleranceMm?: number | undefined;
  readonly deviation?: ScanWorkerDeviation | null | undefined;
  readonly previewTris?: number | null | undefined;
  readonly busy: boolean;
  readonly progressPct: number;
  readonly onChangeMode: (mode: 'decimate' | 'remesh') => void;
  readonly onChangeTargetCount: (value: number) => void;
  readonly onChangeTargetEdgeMm: (value: number) => void;
  readonly onSelectPreset?: ((preset: ScanDecimatePreset) => void) | undefined;
  readonly onChangeToleranceMm?: ((value: number) => void) | undefined;
  readonly onPreview?: (() => void) | undefined;
  readonly onApply: () => void;
  readonly onCancelJob: () => void;
  readonly onClose: () => void;
};

function DecimateModeRow(props: {
  readonly mode: 'decimate' | 'remesh';
  readonly reconstructed: boolean;
  readonly onChangeMode: (m: 'decimate' | 'remesh') => void;
}): ReactElement {
  return (
    <div className="scan-panel__row">
      <span>Mode</span>
      <div className="scan-panel__seg">
        <button
          type="button"
          className={`scan-panel__segbtn${props.mode === 'decimate' ? ' scan-panel__segbtn--active' : ''}`}
          data-testid="scan-mode-decimate"
          onClick={() => {
            props.onChangeMode('decimate');
          }}
        >
          Decimate
        </button>
        <button
          type="button"
          className={`scan-panel__segbtn${props.mode === 'remesh' ? ' scan-panel__segbtn--active' : ''}`}
          disabled={!props.reconstructed}
          data-testid="scan-mode-remesh"
          onClick={() => {
            props.onChangeMode('remesh');
          }}
        >
          Remesh
        </button>
      </div>
    </div>
  );
}

function DecimateInputs(props: {
  readonly mode: 'decimate' | 'remesh';
  readonly reconstructed: boolean;
  readonly targetCount: number;
  readonly targetEdgeMm: number;
  readonly onChangeTargetCount: (v: number) => void;
  readonly onChangeTargetEdgeMm: (v: number) => void;
}): ReactElement {
  if (props.mode === 'decimate') {
    return (
      <div className="scan-panel__row">
        <span>{props.reconstructed ? 'Target faces' : 'Target pts'}</span>
        <input
          type="number"
          min={8}
          max={500000}
          className="scan-panel__input"
          data-testid="scan-decimate-target"
          value={props.targetCount}
          onChange={(e) => {
            const v = Number.parseInt(e.target.value, 10);
            if (Number.isFinite(v) && v >= 4) props.onChangeTargetCount(v);
          }}
        />
      </div>
    );
  }
  return (
    <div className="scan-panel__row">
      <span>Edge (mm)</span>
      <input
        type="number"
        min={0.5}
        step={0.5}
        className="scan-panel__input"
        data-testid="scan-remesh-edge"
        value={props.targetEdgeMm}
        onChange={(e) => {
          const v = Number.parseFloat(e.target.value);
          if (Number.isFinite(v) && v >= 0.25) props.onChangeTargetEdgeMm(v);
        }}
      />
    </div>
  );
}

const DECIMATE_PRESETS: readonly { readonly id: ScanDecimatePreset; readonly label: string }[] = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Med' },
  { id: 'high', label: 'High' },
];

function DecimateToleranceControls(props: {
  readonly preset: ScanDecimatePreset;
  readonly toleranceMm: number;
  readonly deviation: ScanWorkerDeviation | null;
  readonly previewTris: number | null;
  readonly onSelectPreset: (p: ScanDecimatePreset) => void;
  readonly onChangeToleranceMm: (v: number) => void;
}): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Preset</span>
        <div className="scan-panel__seg">
          {DECIMATE_PRESETS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`scan-panel__segbtn${props.preset === opt.id ? ' scan-panel__segbtn--active' : ''}`}
              data-testid={`scan-decimate-preset-${opt.id}`}
              onClick={() => {
                props.onSelectPreset(opt.id);
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
      <div className="scan-panel__row">
        <span>Tolerance (mm)</span>
        <input
          type="number"
          min={0.01}
          max={10}
          step={0.05}
          className="scan-panel__input"
          data-testid="scan-decimate-tolerance"
          value={props.toleranceMm}
          onChange={(e) => {
            const v = Number.parseFloat(e.target.value);
            if (Number.isFinite(v) && v > 0) props.onChangeToleranceMm(v);
          }}
        />
      </div>
      {props.deviation ? (
        <div className="scan-panel__badge" data-testid="scan-decimate-deviation">
          {props.previewTris !== null ? `${String(props.previewTris)} tris · ` : ''}
          Max: {props.deviation.maxErrorMm.toFixed(2)} mm · RMS:{' '}
          {props.deviation.rmsErrorMm.toFixed(2)} mm ·{' '}
          {props.deviation.pctWithinTolerance.toFixed(0)}% in tol
        </div>
      ) : null}
    </>
  );
}

function DecimateFooter(props: {
  readonly mode: 'decimate' | 'remesh';
  readonly busy: boolean;
  readonly progressPct: number;
  readonly onPreview?: (() => void) | undefined;
  readonly onApply: () => void;
  readonly onCancelJob: () => void;
  readonly onClose: () => void;
}): ReactElement {
  return (
    <>
      {props.busy ? (
        <div className="scan-panel__progress">
          <div className="scan-panel__progress-meta">
            <span>@3da/compute worker</span>
            <span>{props.progressPct}%</span>
          </div>
          <div className="scan-panel__bar">
            <i
              className="scan-panel__bar-fill"
              style={{ width: `${String(props.progressPct)}%` }}
            />
          </div>
        </div>
      ) : null}
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-decimate-cancel"
          onClick={props.busy ? props.onCancelJob : props.onClose}
        >
          {props.busy ? 'Cancel Job' : 'Cancel'}
        </button>
        {props.mode === 'decimate' && props.onPreview ? (
          <button
            type="button"
            className="scan-panel__btn"
            data-testid="scan-decimate-preview"
            disabled={props.busy}
            onClick={props.onPreview}
          >
            Preview
          </button>
        ) : null}
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-decimate-apply"
          disabled={props.busy}
          onClick={props.onApply}
        >
          Apply
        </button>
      </div>
    </>
  );
}

export function ScanDecimatePanel(props: ScanDecimatePanelProps): ReactElement {
  return (
    <section
      className="scan-panel"
      data-testid="scan-decimate-panel"
      aria-label="Scan Decimate and Remesh"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onClose();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          props.onApply();
        }
      }}
    >
      <div className="scan-panel__hd">
        <h3 className="scan-panel__title">
          {props.mode === 'decimate' ? 'Scan · Decimate' : 'Scan · Remesh'}
        </h3>
        <span className="scan-panel__sub">Worker</span>
      </div>
      <DecimateModeRow
        mode={props.mode}
        reconstructed={props.scan.reconstructed}
        onChangeMode={props.onChangeMode}
      />
      <DecimateInputs
        mode={props.mode}
        reconstructed={props.scan.reconstructed}
        targetCount={props.targetCount}
        targetEdgeMm={props.targetEdgeMm}
        onChangeTargetCount={props.onChangeTargetCount}
        onChangeTargetEdgeMm={props.onChangeTargetEdgeMm}
      />
      {props.mode === 'decimate' &&
      props.preset &&
      props.toleranceMm !== undefined &&
      props.onSelectPreset &&
      props.onChangeToleranceMm ? (
        <DecimateToleranceControls
          preset={props.preset}
          toleranceMm={props.toleranceMm}
          deviation={props.deviation ?? null}
          previewTris={props.previewTris ?? null}
          onSelectPreset={props.onSelectPreset}
          onChangeToleranceMm={props.onChangeToleranceMm}
        />
      ) : null}
      <div className="scan-panel__row">
        <span>Status</span>
        <div className="scan-panel__value" data-testid="scan-decimate-status">
          {props.scan.reconstructed
            ? `${props.scan.triangleCount.toLocaleString('en-US')} tris`
            : `${props.scan.pointCount.toLocaleString('en-US')} pts`}
        </div>
      </div>
      <DecimateFooter
        mode={props.mode}
        busy={props.busy}
        progressPct={props.progressPct}
        onPreview={props.onPreview}
        onApply={props.onApply}
        onCancelJob={props.onCancelJob}
        onClose={props.onClose}
      />
    </section>
  );
}
