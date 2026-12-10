import './scanPanels.css';
import type { ReactElement } from 'react';
import type { ScanNode } from '@3da/core';
import type { ScanReconstructOptions } from '../scanTypes';

export type ScanReconstructPanelProps = {
  readonly scan: ScanNode;
  readonly options: ScanReconstructOptions;
  readonly busy: boolean;
  readonly progressPct: number;
  readonly onChangeOptions: (opts: ScanReconstructOptions) => void;
  readonly onApply: () => void;
  readonly onCancelJob: () => void;
  readonly onClose: () => void;
};

function ReconstructFields(props: {
  readonly options: ScanReconstructOptions;
  readonly onChangeOptions: (opts: ScanReconstructOptions) => void;
}): ReactElement {
  return (
    <>
      <div className="scan-panel__row">
        <span>Method</span>
        <div className="scan-panel__seg">
          <button
            type="button"
            className={`scan-panel__segbtn${props.options.method === 'sdf' ? ' scan-panel__segbtn--active' : ''}`}
            onClick={() => {
              props.onChangeOptions({ ...props.options, method: 'sdf' });
            }}
          >
            Voxel SDF
          </button>
          <button
            type="button"
            className={`scan-panel__segbtn${props.options.method === 'decimate' ? ' scan-panel__segbtn--active' : ''}`}
            onClick={() => {
              props.onChangeOptions({ ...props.options, method: 'decimate' });
            }}
          >
            Decimate
          </button>
        </div>
      </div>
      <div className="scan-panel__row">
        <span>Target faces</span>
        <input
          type="number"
          min={100}
          max={250000}
          className="scan-panel__input"
          data-testid="scan-recon-faces"
          value={props.options.targetFaces}
          onChange={(e) => {
            const v = Number.parseInt(e.target.value, 10);
            if (Number.isFinite(v) && v >= 12) {
              props.onChangeOptions({ ...props.options, targetFaces: v });
            }
          }}
        />
      </div>
      <div className="scan-panel__row">
        <span>Depth (5–8)</span>
        <input
          type="number"
          min={5}
          max={8}
          className="scan-panel__input"
          data-testid="scan-recon-depth"
          value={props.options.depth}
          onChange={(e) => {
            const v = Number.parseInt(e.target.value, 10);
            if (Number.isFinite(v) && v >= 5 && v <= 8) {
              props.onChangeOptions({ ...props.options, depth: v });
            }
          }}
        />
      </div>
    </>
  );
}

export function ScanReconstructPanel(props: ScanReconstructPanelProps): ReactElement {
  const pct = props.busy ? props.progressPct : props.scan.reconstructed ? 100 : 0;
  const statusText = props.busy
    ? `${String(props.progressPct)}%`
    : props.scan.reconstructed
      ? `${props.scan.triangleCount.toLocaleString('en-US')} tris`
      : 'Ready';

  return (
    <section
      className="scan-panel"
      data-testid="scan-reconstruct-panel"
      aria-label="Reconstruct and Decimate"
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
        <h3 className="scan-panel__title">Reconstruct &amp; Decimate</h3>
        <span className="scan-panel__sub">Worker</span>
      </div>
      <ReconstructFields options={props.options} onChangeOptions={props.onChangeOptions} />
      <div className="scan-panel__progress">
        <div className="scan-panel__progress-meta">
          <span>@3da/compute worker</span>
          <span>{statusText}</span>
        </div>
        <div className="scan-panel__bar">
          <i className="scan-panel__bar-fill" style={{ width: `${String(pct)}%` }} />
        </div>
      </div>
      <div className="scan-panel__actions">
        <button
          type="button"
          className="scan-panel__btn"
          data-testid="scan-recon-cancel"
          onClick={props.busy ? props.onCancelJob : props.onClose}
        >
          Cancel Job
        </button>
        <button
          type="button"
          className="scan-panel__btn scan-panel__btn--primary"
          data-testid="scan-recon-apply"
          disabled={props.busy}
          onClick={props.onApply}
        >
          Apply Mesh
        </button>
      </div>
    </section>
  );
}
