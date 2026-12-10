import './scanPanels.css';
import type { ReactElement } from 'react';
import type { ScanNode } from '@3da/core';

export type ScanDecimatePanelProps = {
  readonly mode: 'decimate' | 'remesh';
  readonly scan: ScanNode;
  readonly targetCount: number;
  readonly targetEdgeMm: number;
  readonly busy: boolean;
  readonly progressPct: number;
  readonly onChangeMode: (mode: 'decimate' | 'remesh') => void;
  readonly onChangeTargetCount: (value: number) => void;
  readonly onChangeTargetEdgeMm: (value: number) => void;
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
      <div className="scan-panel__row">
        <span>Status</span>
        <div className="scan-panel__value" data-testid="scan-decimate-status">
          {props.scan.reconstructed
            ? `${props.scan.triangleCount.toLocaleString('en-US')} tris`
            : `${props.scan.pointCount.toLocaleString('en-US')} pts`}
        </div>
      </div>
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
    </section>
  );
}
